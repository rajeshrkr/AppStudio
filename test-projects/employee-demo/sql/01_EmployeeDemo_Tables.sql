/* =====================================================================
   Employee Demo - test project for React Native Low-Code Studio
   File 1 of 2: tables + mock data.
   Run in an ISOLATED DEVELOPMENT database only (the one listed in
   RNLCS_SQL_TEST_DATABASES). Safe to re-run: drops and recreates the demo objects.
   ===================================================================== */
SET NOCOUNT ON;
GO

IF OBJECT_ID('MobileCodeSample_Employee', 'U') IS NOT NULL DROP TABLE MobileCodeSample_Employee;
IF OBJECT_ID('MobileCodeSample_Department', 'U') IS NOT NULL DROP TABLE MobileCodeSample_Department;
IF OBJECT_ID('MobileCodeSample_EmpUser', 'U') IS NOT NULL DROP TABLE MobileCodeSample_EmpUser;
GO

/* Demo app users (login screen). Passwords are stored as salted SHA2-256 hashes. */
CREATE TABLE MobileCodeSample_EmpUser (
    UserID        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_EmpUser PRIMARY KEY,
    UserCode      NVARCHAR(50)      NOT NULL CONSTRAINT UQ_MobileCodeSample_EmpUser_UserCode UNIQUE,
    DisplayName   NVARCHAR(100)     NOT NULL,
    PasswordSalt  UNIQUEIDENTIFIER  NOT NULL CONSTRAINT DF_MobileCodeSample_EmpUser_Salt DEFAULT NEWID(),
    PasswordHash  VARBINARY(32)     NOT NULL,
    IsActive      BIT               NOT NULL CONSTRAINT DF_MobileCodeSample_EmpUser_IsActive DEFAULT 1,
    CreatedOn     DATETIME2(0)      NOT NULL CONSTRAINT DF_MobileCodeSample_EmpUser_CreatedOn DEFAULT SYSUTCDATETIME()
);
GO

CREATE TABLE MobileCodeSample_Department (
    DepartmentID   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_Department PRIMARY KEY,
    DepartmentName NVARCHAR(100)     NOT NULL CONSTRAINT UQ_MobileCodeSample_Department_Name UNIQUE,
    IsActive       BIT               NOT NULL CONSTRAINT DF_MobileCodeSample_Department_IsActive DEFAULT 1,
    SortOrder      INT               NOT NULL CONSTRAINT DF_MobileCodeSample_Department_SortOrder DEFAULT 0
);
GO

CREATE TABLE MobileCodeSample_Employee (
    EmployeeID    INT IDENTITY(101,1) NOT NULL CONSTRAINT PK_MobileCodeSample_Employee PRIMARY KEY,
    EmployeeName  NVARCHAR(100)       NOT NULL,
    Salary        DECIMAL(12,2)       NOT NULL CONSTRAINT CK_MobileCodeSample_Employee_Salary CHECK (Salary > 0),
    DepartmentID  INT                 NOT NULL CONSTRAINT FK_MobileCodeSample_Employee_Department
                                      REFERENCES MobileCodeSample_Department (DepartmentID),
    CreatedBy     NVARCHAR(50)        NULL,
    CreatedOn     DATETIME2(0)        NOT NULL CONSTRAINT DF_MobileCodeSample_Employee_CreatedOn DEFAULT SYSUTCDATETIME()
);
GO

/* ---------- Mock data ---------- */
DECLARE @Users TABLE (UserCode NVARCHAR(50), DisplayName NVARCHAR(100), PlainPassword NVARCHAR(100), IsActive BIT);
INSERT INTO @Users VALUES
    (N'admin',   N'Demo Administrator', N'Admin@123',   1),
    (N'test',    N'Test User',          N'Test@123',    1),
    (N'blocked', N'Blocked User',       N'Blocked@123', 0);   -- inactive: shows the "account disabled" message

INSERT INTO MobileCodeSample_EmpUser (UserCode, DisplayName, PasswordSalt, PasswordHash, IsActive)
SELECT u.UserCode, u.DisplayName, s.Salt,
       HASHBYTES('SHA2_256', CONVERT(NVARCHAR(36), s.Salt) + u.PlainPassword),
       u.IsActive
FROM @Users u
CROSS APPLY (SELECT NEWID() AS Salt) s;

INSERT INTO MobileCodeSample_Department (DepartmentName, IsActive, SortOrder) VALUES
    (N'Finance', 1, 1),
    (N'Human Resources', 1, 2),
    (N'Information Technology', 1, 3),
    (N'Sales', 1, 4),
    (N'Operations', 1, 5),
    (N'Legacy Projects', 0, 9);          -- inactive: not listed, rejected on save

/* Existing employee: saving "Ravi Kumar" in Information Technology shows the duplicate message. */
INSERT INTO MobileCodeSample_Employee (EmployeeName, Salary, DepartmentID, CreatedBy)
SELECT N'Ravi Kumar', 65000, DepartmentID, N'admin' FROM MobileCodeSample_Department WHERE DepartmentName = N'Information Technology';
GO

SELECT UserCode, DisplayName, IsActive FROM MobileCodeSample_EmpUser;
SELECT * FROM MobileCodeSample_Department ORDER BY SortOrder;
SELECT * FROM MobileCodeSample_Employee;
GO
