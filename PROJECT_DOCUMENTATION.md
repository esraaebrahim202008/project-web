# CodeLearn Project Documentation

## 1. Project overview
CodeLearn is a web-based learning platform that lets students choose a programming language and difficulty, practise questions, take quizzes, monitor learning progress, manage a profile, and access learning resources.

## 2. Stakeholders
- **Students:** use practice questions, quizzes, progress tracking, profiles and resources.
- **Teaching staff / project evaluators:** assess correctness, usability, code quality, validation, server-side implementation and database design.
- **Project development team:** maintains the frontend, API and database.

## 3. Functional requirements
1. A student can create an account and log in using an email and password.
2. The system validates registration and profile inputs.
3. A student can choose a programming language, topic and difficulty.
4. The practice page displays only questions matching the selected filters.
5. A student can mark a question as completed.
6. The system stores completed questions and quiz results for the signed-in student.
7. A student can view learning progress and quiz history.
8. A student can edit their display name, email and learning preferences.
9. A student can view and add learning resources.
10. A student can reset learning progress without deleting their account.
11. A student can log out; pages other than the welcome, log-in and sign-up pages are only available to a logged-in student.
12. A student can take a quiz and see which answers were correct or incorrect.
13. A student can complete programming challenges to earn points and post questions to the community page.

## 4. Non-functional requirements
- **Usability:** clear labels, feedback messages and familiar navigation.
- **Compatibility:** standard HTML, CSS and JavaScript; serve the frontend from a local web server.
- **Maintainability:** separate HTML, CSS, JavaScript, JSON data and ASP.NET API files.
- **Security:** server-side validation, hashed passwords and JWT-protected student data endpoints.
- **Data integrity:** unique student emails and unique data keys per student.
- **Performance:** asynchronous JSON API calls and lightweight local static assets.

## 5. System architecture
The browser renders the HTML/CSS interface. JavaScript calls the ASP.NET Core Web API using asynchronous `fetch()` requests and JSON. The API validates requests, authenticates users and uses Entity Framework Core to read/write SQL Server.

```mermaid
flowchart LR
    A[Student Browser] -->|HTML CSS JavaScript| B[CodeLearn Frontend]
    B -->|JSON AJAX / fetch| C[ASP.NET Core Web API]
    C -->|Entity Framework Core| D[(SQL Server)]
```

## 6. UML diagrams

### 6.1 Use case diagram
```mermaid
flowchart LR
    Student((Student))
    Server((CodeLearn API))
    Student --- UC1([Create account])
    Student --- UC2([Log in])
    Student --- UC3([Filter questions by language, topic and difficulty])
    Student --- UC4([Mark question as completed])
    Student --- UC5([Take quiz])
    Student --- UC6([View progress and quiz history])
    Student --- UC7([Edit profile and preferences])
    Student --- UC8([View / add learning resources])
    Student --- UC9([Reset progress])
    UC1 --- Server
    UC2 --- Server
    UC6 --- Server
    UC7 --- Server
    UC9 --- Server
```

### 6.2 Class diagram (server side)
```mermaid
classDiagram
    class Student {
        +int Id
        +string Name
        +string Email
        +string PasswordHash
        +DateTime CreatedAt
        +ICollection~StudentData~ Data
    }
    class StudentData {
        +int Id
        +int StudentId
        +string Key
        +string JsonValue
        +DateTime UpdatedAt
    }
    class CodeLearnDbContext {
        +DbSet~Student~ Students
        +DbSet~StudentData~ StudentData
    }
    Student "1" --> "0..*" StudentData : owns
    CodeLearnDbContext ..> Student
    CodeLearnDbContext ..> StudentData
```

### 6.3 Sequence diagram: log in
```mermaid
sequenceDiagram
    actor S as Student
    participant B as Browser (api.js)
    participant A as ASP.NET Core API
    participant D as SQL Server
    S->>B: Enter email and password, press Log in
    B->>B: Validate with regular expressions
    B->>A: POST /api/auth/login (JSON)
    A->>A: Validate input again
    A->>D: Find student by email
    D-->>A: Student row
    A->>A: Verify password hash, create JWT
    A-->>B: 200 { token, student }
    B->>A: GET /api/data, GET /api/me (Bearer token)
    A-->>B: Saved progress and profile (JSON)
    B-->>S: Redirect to home.html
```

## 7. Database relationship (ER model)
```mermaid
erDiagram
    STUDENTS ||--o{ STUDENT_DATA : owns
    STUDENTS {
        int Id PK
        string Name
        string Email UK
        string PasswordHash
        datetime CreatedAt
    }
    STUDENT_DATA {
        int Id PK
        int StudentId FK
        string Key
        text JsonValue
        datetime UpdatedAt
    }
```

## 8. Validation plan
- **Client side:** required fields, email input type, password length/pattern, and JavaScript regular-expression checks (`EMAIL_PATTERN`, `PASSWORD_PATTERN` in `api.js`, email check in `script.js`) with clear messages shown under the form.
- **Server side:** validates name length, email syntax, password length and composition, duplicate emails, profile updates and data-key format. The API does not rely on client validation.
- **Database:** unique constraints protect email and per-student data-key uniqueness.

## 9. Testing checklist
- Register with valid values; verify the student row is created.
- Attempt duplicate email registration; expect a conflict message.
- Try invalid email/short password; expect validation errors.
- Log in with correct and incorrect credentials.
- Update profile; refresh and verify persisted values.
- Complete a practice question and verify progress after signing out and back in.
- Save quiz results and verify the My Learning history.
- Verify one student's records are not returned to another student.
- Try API access without a token; protected endpoints should reject the request.
- Open `home.html` while logged out; expect a redirect to the log-in page.
- Log out, log in as a different student; the previous student's progress must not appear.
- Reset progress in Settings, refresh the page; progress must stay at zero.
