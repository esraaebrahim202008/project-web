namespace CodeLearn.Api.Models;

public class Student
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public ICollection<StudentData> Data { get; set; } = new List<StudentData>();
}

public class StudentData
{
    public int Id { get; set; }
    public int StudentId { get; set; }
    public string Key { get; set; } = "";
    public string JsonValue { get; set; } = "null";
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public Student Student { get; set; } = null!;
}
