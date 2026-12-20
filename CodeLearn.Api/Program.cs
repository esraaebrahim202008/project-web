using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CodeLearn.Api.Data;
using CodeLearn.Api.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDbContext<CodeLearnDbContext>(o =>
    o.UseSqlServer(builder.Configuration.GetConnectionString("CodeLearn")));
builder.Services.AddScoped<IPasswordHasher<Student>, PasswordHasher<Student>>();

var jwt = builder.Configuration.GetSection("Jwt");
var keyText = jwt["Key"] ?? throw new InvalidOperationException("Jwt:Key is missing.");
if (Encoding.UTF8.GetByteCount(keyText) < 32)
    throw new InvalidOperationException("Jwt:Key must contain at least 32 bytes.");
var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(keyText));

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o => o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidateAudience = true, ValidateIssuerSigningKey = true,
        ValidateLifetime = true, ValidIssuer = jwt["Issuer"], ValidAudience = jwt["Audience"],
        IssuerSigningKey = signingKey, ClockSkew = TimeSpan.FromSeconds(30)
    });
builder.Services.AddAuthorization();

// Development-friendly CORS for Live Server ports. Restrict this to the real site domain in production.
builder.Services.AddCors(o => o.AddPolicy("Frontend", p => p
    .SetIsOriginAllowed(origin =>
    {
        // "null" is the origin a browser sends when a page is opened straight from disk (file://).
        if (origin == "null") return true;
        if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri)) return false;
        return uri.Host is "localhost" or "127.0.0.1";
    }).AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

// Create the SQL Server database and tables on startup, so sign-up works even if
// "dotnet ef database update" was never run. Uses migrations when they exist.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<CodeLearnDbContext>();
    try
    {
        if (db.Database.GetMigrations().Any()) db.Database.Migrate();
        else db.Database.EnsureCreated();
        app.Logger.LogInformation("CodeLearn database is ready.");
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Could not connect to or create the database. Check ConnectionStrings:CodeLearn in appsettings.json and that SQL Server/LocalDB is installed and running.");
    }
}

app.UseCors("Frontend");

// Turn unhandled server errors into a JSON message. Without this, a crash (for example a
// database that cannot be reached) loses the CORS headers and the browser only says "Failed to fetch".
app.Use(async (context, next) =>
{
    try { await next(); }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Unhandled error on {Path}", context.Request.Path);
        if (context.Response.HasStarted) throw;
        var isDatabaseError = false;
        for (var e = ex; e is not null; e = e.InnerException)
            if (e is System.Data.Common.DbException) isDatabaseError = true;
        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        await context.Response.WriteAsJsonAsync(new
        {
            message = isDatabaseError
                ? "The server cannot reach the database. Check that SQL Server/LocalDB is running and the connection string in appsettings.json is correct."
                : "An unexpected server error occurred. Check the API terminal for details."
        });
    }
});
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/api/health", () => Results.Ok(new { status = "CodeLearn API is running" }));

app.MapPost("/api/auth/register", async (RegisterRequest request, CodeLearnDbContext db,
    IPasswordHasher<Student> hasher, IConfiguration config) =>
{
    var validation = ValidateRegistration(request);
    if (validation is not null) return Results.BadRequest(new { message = validation });

    var email = request.Email!.Trim().ToLowerInvariant();
    if (await db.Students.AnyAsync(s => s.Email == email))
        return Results.Conflict(new { message = "An account with this email already exists." });

    var student = new Student { Name = request.Name!.Trim(), Email = email };
    student.PasswordHash = hasher.HashPassword(student, request.Password!);
    db.Students.Add(student);
    await db.SaveChangesAsync();
    return Results.Ok(CreateToken(student, config));
});

app.MapPost("/api/auth/login", async (LoginRequest request, CodeLearnDbContext db,
    IPasswordHasher<Student> hasher, IConfiguration config) =>
{
    if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password))
        return Results.BadRequest(new { message = "Email and password are required." });

    var email = request.Email!.Trim().ToLowerInvariant();
    var student = await db.Students.SingleOrDefaultAsync(s => s.Email == email);
    if (student is null || hasher.VerifyHashedPassword(student, student.PasswordHash, request.Password!)
        == PasswordVerificationResult.Failed)
        return Results.Json(new { message = "Incorrect email or password." }, statusCode: StatusCodes.Status401Unauthorized);

    return Results.Ok(CreateToken(student, config));
});

app.MapGet("/api/me", async (ClaimsPrincipal user, CodeLearnDbContext db) =>
{
    var student = await CurrentStudent(user, db);
    return student is null ? Results.Unauthorized() : Results.Ok(new { student.Id, student.Name, student.Email });
}).RequireAuthorization();

app.MapPut("/api/me", async (ProfileRequest request, ClaimsPrincipal user, CodeLearnDbContext db) =>
{
    var student = await CurrentStudent(user, db);
    if (student is null) return Results.Unauthorized();

    var name = request.Name?.Trim() ?? "";
    var email = request.Email?.Trim().ToLowerInvariant() ?? "";
    if (name.Length is < 2 or > 80)
        return Results.BadRequest(new { message = "Name must contain between 2 and 80 characters." });
    if (!IsValidEmail(email))
        return Results.BadRequest(new { message = "Please enter a valid email address." });
    if (await db.Students.AnyAsync(s => s.Email == email && s.Id != student.Id))
        return Results.Conflict(new { message = "That email is already used by another account." });

    student.Name = name;
    student.Email = email;
    await db.SaveChangesAsync();
    return Results.Ok(new { student.Id, student.Name, student.Email });
}).RequireAuthorization();

app.MapGet("/api/data", async (ClaimsPrincipal user, CodeLearnDbContext db) =>
{
    var student = await CurrentStudent(user, db);
    if (student is null) return Results.Unauthorized();
    var values = await db.StudentData.Where(x => x.StudentId == student.Id)
        .ToDictionaryAsync(x => x.Key, x => JsonDocument.Parse(x.JsonValue).RootElement.Clone());
    return Results.Ok(values);
}).RequireAuthorization();

app.MapPut("/api/data/{key}", async (string key, JsonElement value, ClaimsPrincipal user, CodeLearnDbContext db) =>
{
    if (key.Length is < 1 or > 80 || key.Any(c => !char.IsLetterOrDigit(c) && c != '_'))
        return Results.BadRequest(new { message = "Invalid data key." });
    if (value.ValueKind == JsonValueKind.Undefined)
        return Results.BadRequest(new { message = "A JSON value is required." });

    var student = await CurrentStudent(user, db);
    if (student is null) return Results.Unauthorized();

    var row = await db.StudentData.SingleOrDefaultAsync(x => x.StudentId == student.Id && x.Key == key);
    if (row is null)
        db.StudentData.Add(new StudentData { StudentId = student.Id, Key = key, JsonValue = value.GetRawText() });
    else
    {
        row.JsonValue = value.GetRawText();
        row.UpdatedAt = DateTime.UtcNow;
    }
    await db.SaveChangesAsync();
    return Results.NoContent();
}).RequireAuthorization();

app.MapDelete("/api/data/progress", async (ClaimsPrincipal user, CodeLearnDbContext db) =>
{
    var student = await CurrentStudent(user, db);
    if (student is null) return Results.Unauthorized();
    var keys = new[] { "codelearnCompletedQuestions", "codelearnQuizResults", "codelearnPoints", "codelearnCompletedChallenges" };
    var rows = await db.StudentData.Where(x => x.StudentId == student.Id && keys.Contains(x.Key)).ToListAsync();
    db.StudentData.RemoveRange(rows);
    await db.SaveChangesAsync();
    return Results.NoContent();
}).RequireAuthorization();

app.Run();

static string? ValidateRegistration(RegisterRequest request)
{
    var name = request.Name?.Trim() ?? "";
    var email = request.Email?.Trim() ?? "";
    var password = request.Password ?? "";
    if (name.Length is < 2 or > 80) return "Name must contain between 2 and 80 characters.";
    if (!IsValidEmail(email)) return "Please enter a valid email address.";
    if (password.Length < 8 || password.Length > 128) return "Password must contain between 8 and 128 characters.";
    if (!password.Any(char.IsLetter) || !password.Any(char.IsDigit))
        return "Password must contain at least one letter and one number.";
    return null;
}
static bool IsValidEmail(string email) =>
    email.Length <= 254 && Regex.IsMatch(email, @"^[^@\s]+@[^@\s]+\.[^@\s]+$");

static async Task<Student?> CurrentStudent(ClaimsPrincipal user, CodeLearnDbContext db)
{
    var id = user.FindFirstValue(ClaimTypes.NameIdentifier);
    return int.TryParse(id, out var studentId)
        ? await db.Students.Include(s => s.Data).SingleOrDefaultAsync(s => s.Id == studentId)
        : null;
}
static object CreateToken(Student student, IConfiguration config)
{
    var section = config.GetSection("Jwt");
    var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(section["Key"]!));
    var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
    var token = new JwtSecurityToken(section["Issuer"], section["Audience"],
        new[] { new Claim(ClaimTypes.NameIdentifier, student.Id.ToString()), new Claim(ClaimTypes.Email, student.Email) },
        expires: DateTime.UtcNow.AddHours(8), signingCredentials: credentials);
    return new { token = new JwtSecurityTokenHandler().WriteToken(token), student = new { student.Id, student.Name, student.Email } };
}
record RegisterRequest(string? Name, string? Email, string? Password);
record LoginRequest(string? Email, string? Password);
record ProfileRequest(string? Name, string? Email);
