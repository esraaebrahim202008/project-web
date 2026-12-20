using CodeLearn.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CodeLearn.Api.Data;

public class CodeLearnDbContext(DbContextOptions<CodeLearnDbContext> options) : DbContext(options)
{
    public DbSet<Student> Students => Set<Student>();
    public DbSet<StudentData> StudentData => Set<StudentData>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Student>().HasIndex(x => x.Email).IsUnique();
        modelBuilder.Entity<StudentData>().HasIndex(x => new { x.StudentId, x.Key }).IsUnique();
        modelBuilder.Entity<StudentData>().HasOne(x => x.Student).WithMany(x => x.Data).HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Cascade);
    }
}
