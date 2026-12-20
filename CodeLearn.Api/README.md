# CodeLearn — ASP.NET Core + SQL Server edition

## Technology and evaluation coverage
- **HTML (2 marks):** semantic page structure, labels, correctly associated form controls, required fields and input types.
- **CSS (2 marks):** the original external `try1.css` is retained; content and presentation remain separated.
- **JavaScript (2 marks):** shared `script.js` and `api.js` contain reusable functions, event handlers, filtering, progress tracking and API communication.
- **Validation (2 marks):** browser-side validation uses HTML constraints and JavaScript checks; ASP.NET validates registration/profile values again on the server.
- **XML/JSON AJAX (1 mark):** frontend uses asynchronous `fetch()` requests with JSON request/response bodies; question/resource data is also read from `data.json`.
- **ASP.NET server side (5 marks):** ASP.NET Core Web API provides registration, login, profile, and student-data endpoints.
- **Database (5 marks):** Entity Framework Core + SQL Server stores Students and StudentData tables, with unique email and per-student data-key constraints.
- **Functionality/features (2 marks):** language/topic/difficulty filtering, completed questions, quiz history, preferences, profiles and resources.
- **UX/design (2 marks):** existing CodeLearn design and stylesheet are preserved; responsive rules remain in `try1.css`.
- **Documentation (2 marks):** see `PROJECT_DOCUMENTATION.md` for stakeholders, requirements and architecture/ER diagram.

## Requirements
- .NET 10 SDK (this project targets `net10.0`)
- SQL Server LocalDB, SQL Server Express, or a SQL Server instance
- VS Code Live Server or another local static web server for the frontend

## Run the backend (PowerShell)
Open a terminal in this `CodeLearn.Api` directory. Run one command at a time:

```powershell
dotnet --list-sdks
dotnet restore
dotnet tool install --global dotnet-ef --version 10.0.0
dotnet ef migrations add InitialCreate
dotnet ef database update
dotnet run --urls http://localhost:5000
```

If `dotnet-ef` is already installed, use `dotnet tool update --global dotnet-ef --version 10.0.0`.
The first migration command creates the EF migration source; the database update command creates the SQL Server database/tables. Keep the backend terminal open.

Default connection string uses SQL Server LocalDB:
`Server=(localdb)\\MSSQLLocalDB;Database=CodeLearnDb;Trusted_Connection=True;TrustServerCertificate=True;`

If LocalDB is not installed, change `ConnectionStrings:CodeLearn` in `appsettings.json` to your SQL Server instance connection string.

## Run the frontend
Open the `project web` folder in VS Code and choose **Go Live** (Live Server). The site starts at `index.html` (welcome page). Pages other than the welcome, log-in and sign-up pages require a logged-in student; without one they redirect to `login.html`.
The API client in `api.js` points to `http://localhost:5000`. The development CORS policy accepts localhost and 127.0.0.1 origins. Production deployments must use HTTPS and a restricted, explicit frontend origin.

Check the API at `http://localhost:5000/api/health`; it should return:
```json
{"status":"CodeLearn API is running"}
```

## Troubleshooting "Failed to fetch" on sign-up / log-in
"Failed to fetch" means the browser got **no usable answer** from `http://localhost:5000`. Check in this order:
1. **Is the API running?** Open `http://localhost:5000/api/health`. If it does not load, start it with `dotnet run` in `CodeLearn.Api` and keep that terminal open. If `dotnet run` fails to build, run `dotnet --list-sdks`: this project needs a **10.x** SDK.
2. **Right port?** The API must listen on port 5000 (`Properties/launchSettings.json` sets this for `dotnet run` and Visual Studio). If the terminal shows another port, the website cannot find it.
3. **Database reachable?** On startup the API now creates the database automatically. If the terminal shows "Could not connect to or create the database", fix `ConnectionStrings:CodeLearn` in `appsettings.json` (LocalDB is Windows-only; use SQL Server Express or another instance otherwise).
4. The sign-up page now shows the server's real error message instead of "Failed to fetch".

## API endpoints
- `POST /api/auth/register` — create an account; password is hashed before storage.
- `POST /api/auth/login` — authenticate and receive a JWT.
- `GET /api/me` — get the signed-in student's profile.
- `PUT /api/me` — validate and update profile name/email.
- `GET /api/data` — retrieve the signed-in student's saved JSON data.
- `PUT /api/data/{key}` — insert/update one JSON data item for the signed-in student.
- `DELETE /api/data/progress` — delete progress records without deleting the account.

## Data model
- `Students`: Id, Name, Email, PasswordHash, CreatedAt.
- `StudentData`: Id, StudentId, Key, JsonValue, UpdatedAt.
Each StudentData record belongs to one Student. A unique index prevents duplicate email addresses and another unique index prevents duplicate keys for the same student.

## Validation
Client-side checks improve usability but are not trusted for security. The API repeats validation on the server, including name length, email format, password length/complexity, duplicate email, profile data and JSON key constraints. Passwords are stored as password hashes, never as plain text.

## Security note
The JWT key in `appsettings.json` is a development placeholder. Replace it with a long random secret for local testing and use environment variables or .NET User Secrets for deployment. Do not publish real credentials or secrets.
