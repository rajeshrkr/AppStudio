/* =====================================================================
   Employee Demo - test project for React Native Low-Code Studio
   File 2 of 2: stored procedures.
   Every procedure returns ONE result set whose first row has:
     MsgCode  0 = success, 1 = business/validation error, 2 = unexpected error
     MsgDesc  a message that can be shown to the user as is
   The Studio actions check $.resultSets[0].rows[0].MsgCode and show MsgDesc.
   Parameter types are NVARCHAR / INT only (what the Studio SQL test runner accepts);
   salary arrives as text and is converted and validated here.
   ===================================================================== */
SET NOCOUNT ON;
GO

/* ---------- Login ---------- */
CREATE OR ALTER PROCEDURE MobileCodeSample_EmpUser_Login_sp
    @UserId   NVARCHAR(50),
    @Password NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        SET @UserId = LTRIM(RTRIM(ISNULL(@UserId, N'')));

        IF @UserId = N'' OR ISNULL(@Password, N'') = N''
        BEGIN
            SELECT 1 AS MsgCode, N'Enter your user ID and password.' AS MsgDesc,
                   CAST(NULL AS NVARCHAR(50)) AS UserId, CAST(NULL AS NVARCHAR(100)) AS DisplayName;
            RETURN;
        END;

        DECLARE @DisplayName NVARCHAR(100), @IsActive BIT, @Ok BIT = 0;
        SELECT @DisplayName = DisplayName,
               @IsActive    = IsActive,
               @Ok          = CASE WHEN PasswordHash = HASHBYTES('SHA2_256', CONVERT(NVARCHAR(36), PasswordSalt) + @Password) THEN 1 ELSE 0 END
        FROM MobileCodeSample_EmpUser
        WHERE UserCode = @UserId;

        /* Same message for unknown user and wrong password, so user IDs cannot be guessed. */
        IF @DisplayName IS NULL OR @Ok = 0
        BEGIN
            SELECT 1 AS MsgCode, N'Invalid user ID or password.' AS MsgDesc,
                   CAST(NULL AS NVARCHAR(50)) AS UserId, CAST(NULL AS NVARCHAR(100)) AS DisplayName;
            RETURN;
        END;

        IF @IsActive = 0
        BEGIN
            SELECT 1 AS MsgCode, N'Your account is disabled. Contact the administrator.' AS MsgDesc,
                   CAST(NULL AS NVARCHAR(50)) AS UserId, CAST(NULL AS NVARCHAR(100)) AS DisplayName;
            RETURN;
        END;

        SELECT 0 AS MsgCode, N'Welcome, ' + @DisplayName + N'.' AS MsgDesc, @UserId AS UserId, @DisplayName AS DisplayName;
    END TRY
    BEGIN CATCH
        SELECT 2 AS MsgCode, N'Sign in is not available right now. Please try again.' AS MsgDesc,
               CAST(NULL AS NVARCHAR(50)) AS UserId, CAST(NULL AS NVARCHAR(100)) AS DisplayName;
    END CATCH;
END;
GO

/* ---------- Department combo ---------- */
CREATE OR ALTER PROCEDURE MobileCodeSample_Department_List_sp
AS
BEGIN
    SET NOCOUNT ON;
    SELECT DepartmentID, DepartmentName
    FROM MobileCodeSample_Department
    WHERE IsActive = 1
    ORDER BY SortOrder, DepartmentName;
END;
GO

/* ---------- Employee save ---------- */
CREATE OR ALTER PROCEDURE MobileCodeSample_Employee_Save_sp
    @EmployeeName NVARCHAR(100),
    @Salary       NVARCHAR(30),
    @DepartmentID INT,
    @UserId       NVARCHAR(50) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        DECLARE @Name NVARCHAR(100) = LTRIM(RTRIM(ISNULL(@EmployeeName, N'')));
        DECLARE @SalaryValue DECIMAL(12,2) = TRY_CONVERT(DECIMAL(12,2), NULLIF(LTRIM(RTRIM(@Salary)), N''));
        DECLARE @DepartmentName NVARCHAR(100);

        IF @Name = N''
        BEGIN SELECT 1 AS MsgCode, N'Employee name is required.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID; RETURN; END;

        IF LEN(@Name) < 2
        BEGIN SELECT 1 AS MsgCode, N'Employee name needs at least 2 characters.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID; RETURN; END;

        IF @Name LIKE N'%[0-9]%'
        BEGIN SELECT 1 AS MsgCode, N'Employee name cannot contain digits.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID; RETURN; END;

        IF NULLIF(LTRIM(RTRIM(ISNULL(@Salary, N''))), N'') IS NULL
        BEGIN SELECT 1 AS MsgCode, N'Salary is required.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID; RETURN; END;

        IF @SalaryValue IS NULL
        BEGIN SELECT 1 AS MsgCode, N'Salary must be a number, for example 45000.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID; RETURN; END;

        IF @SalaryValue <= 0 OR @SalaryValue > 10000000
        BEGIN SELECT 1 AS MsgCode, N'Salary must be between 1 and 10,000,000.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID; RETURN; END;

        IF @DepartmentID IS NULL
        BEGIN SELECT 1 AS MsgCode, N'Select a department.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID; RETURN; END;

        SELECT @DepartmentName = DepartmentName
        FROM MobileCodeSample_Department
        WHERE DepartmentID = @DepartmentID AND IsActive = 1;

        IF @DepartmentName IS NULL
        BEGIN SELECT 1 AS MsgCode, N'The selected department is not available. Reload the screen and choose again.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID; RETURN; END;

        IF EXISTS (SELECT 1 FROM MobileCodeSample_Employee WHERE EmployeeName = @Name AND DepartmentID = @DepartmentID)
        BEGIN SELECT 1 AS MsgCode, N'An employee named "' + @Name + N'" already exists in ' + @DepartmentName + N'.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID; RETURN; END;

        INSERT INTO MobileCodeSample_Employee (EmployeeName, Salary, DepartmentID, CreatedBy)
        VALUES (@Name, @SalaryValue, @DepartmentID, NULLIF(@UserId, N''));

        DECLARE @NewID INT = CAST(SCOPE_IDENTITY() AS INT);
        SELECT 0 AS MsgCode,
               N'Employee "' + @Name + N'" saved in ' + @DepartmentName + N' (ID ' + CAST(@NewID AS NVARCHAR(12)) + N').' AS MsgDesc,
               @NewID AS EmployeeID;
    END TRY
    BEGIN CATCH
        SELECT 2 AS MsgCode, N'The employee could not be saved. Please try again.' AS MsgDesc, CAST(NULL AS INT) AS EmployeeID;
    END CATCH;
END;
GO
