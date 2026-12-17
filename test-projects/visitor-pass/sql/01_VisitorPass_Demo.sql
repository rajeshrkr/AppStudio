/* Visitor Pass demo. SQL Server 2016+. Run in a TEST database. */
SET NOCOUNT ON;
GO
IF OBJECT_ID('MobileCode_VisitorFeedback','U') IS NULL CREATE TABLE MobileCode_VisitorFeedback(FeedbackID INT IDENTITY PRIMARY KEY,PassID INT NOT NULL UNIQUE,Rating TINYINT NOT NULL CHECK(Rating BETWEEN 1 AND 5),Remarks NVARCHAR(1000) NULL,SubmittedOn DATETIME2 NOT NULL DEFAULT SYSDATETIME());
IF OBJECT_ID('MobileCode_VisitorPassHistory','U') IS NULL CREATE TABLE MobileCode_VisitorPassHistory(HistoryID INT IDENTITY PRIMARY KEY,PassID INT NOT NULL,ActionCode VARCHAR(30) NOT NULL,ActionBy NVARCHAR(50) NOT NULL,ActionOn DATETIME2 NOT NULL DEFAULT SYSDATETIME(),Remarks NVARCHAR(500) NULL);
IF OBJECT_ID('MobileCode_VisitorPass','U') IS NULL CREATE TABLE MobileCode_VisitorPass(PassID INT IDENTITY PRIMARY KEY,PassNo AS ('VP-'+RIGHT('000000'+CONVERT(VARCHAR(12),PassID),6)) PERSISTED,VisitorName NVARCHAR(120) NOT NULL,MobileNo NVARCHAR(20) NOT NULL,EmployeeID INT NOT NULL,Purpose NVARCHAR(250) NOT NULL,PhotoData NVARCHAR(MAX) NULL,StatusCode VARCHAR(25) NOT NULL DEFAULT 'REGISTERED',CreatedBy NVARCHAR(50) NOT NULL,CreatedOn DATETIME2 NOT NULL DEFAULT SYSDATETIME(),GateInOn DATETIME2 NULL,AcceptedOn DATETIME2 NULL,MeetingStartOn DATETIME2 NULL,MeetingEndOn DATETIME2 NULL,GateOutOn DATETIME2 NULL,FeedbackToken UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() UNIQUE);
IF OBJECT_ID('MobileCode_VisitorEmployee','U') IS NULL CREATE TABLE MobileCode_VisitorEmployee(EmployeeID INT PRIMARY KEY,EmployeeName NVARCHAR(120) NOT NULL,Department NVARCHAR(100) NOT NULL,IsActive BIT NOT NULL DEFAULT 1);
IF OBJECT_ID('MobileCode_VisitorUser','U') IS NULL CREATE TABLE MobileCode_VisitorUser(UserCode NVARCHAR(50) PRIMARY KEY,DisplayName NVARCHAR(120) NOT NULL,UserRole VARCHAR(20) NOT NULL CHECK(UserRole IN ('SECURITY','EMPLOYEE')),EmployeeID INT NULL,DemoPassword NVARCHAR(100) NOT NULL,IsActive BIT NOT NULL DEFAULT 1);
GO
IF NOT EXISTS(SELECT 1 FROM MobileCode_VisitorEmployee WHERE EmployeeID=101)
INSERT MobileCode_VisitorEmployee(EmployeeID,EmployeeName,Department) VALUES (101,N'Anita Kumar',N'IT'),(102,N'Ravi Shankar',N'Finance'),(103,N'Meena Raj',N'HR'),(104,N'Karthik S',N'Operations');
IF NOT EXISTS(SELECT 1 FROM MobileCode_VisitorUser WHERE UserCode='security1')
INSERT MobileCode_VisitorUser(UserCode,DisplayName,UserRole,EmployeeID,DemoPassword) VALUES (N'security1',N'Gate Security', 'SECURITY',NULL,N'demo123'),(N'emp101',N'Anita Kumar','EMPLOYEE',101,N'demo123'),(N'emp102',N'Ravi Shankar','EMPLOYEE',102,N'demo123'),(N'emp103',N'Meena Raj','EMPLOYEE',103,N'demo123');
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_Login_sp @UserCode NVARCHAR(50),@Password NVARCHAR(100)
AS BEGIN SET NOCOUNT ON;
SELECT CASE WHEN UserCode IS NULL THEN 1 ELSE 0 END MsgCode,CASE WHEN UserCode IS NULL THEN N'Invalid login' ELSE N'Login successful' END MsgDesc,UserCode,DisplayName,UserRole,EmployeeID FROM (SELECT TOP 1 UserCode,DisplayName,UserRole,EmployeeID FROM MobileCode_VisitorUser WHERE UserCode=@UserCode AND DemoPassword=@Password AND IsActive=1) X
UNION ALL SELECT 1,N'Invalid login',NULL,NULL,NULL,NULL WHERE NOT EXISTS(SELECT 1 FROM MobileCode_VisitorUser WHERE UserCode=@UserCode AND DemoPassword=@Password AND IsActive=1);
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_EmployeeList_sp
AS BEGIN SET NOCOUNT ON; SELECT 0 MsgCode,N'OK' MsgDesc,EmployeeID,EmployeeName,Department FROM MobileCode_VisitorEmployee WHERE IsActive=1 ORDER BY EmployeeName; END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_CreatePass_sp @VisitorName NVARCHAR(120),@MobileNo NVARCHAR(20),@EmployeeID INT,@Purpose NVARCHAR(250),@CreatedBy NVARCHAR(50),@PhotoData NVARCHAR(MAX)=NULL
AS BEGIN SET NOCOUNT ON; BEGIN TRY
IF NULLIF(LTRIM(RTRIM(@VisitorName)),'') IS NULL OR @MobileNo NOT LIKE '+%' AND (LEN(@MobileNo)<10 OR @MobileNo LIKE '%[^0-9]%') OR NULLIF(LTRIM(RTRIM(@Purpose)),'') IS NULL OR NOT EXISTS(SELECT 1 FROM MobileCode_VisitorEmployee WHERE EmployeeID=@EmployeeID AND IsActive=1) OR NOT EXISTS(SELECT 1 FROM MobileCode_VisitorUser WHERE UserCode=@CreatedBy AND UserRole='SECURITY' AND IsActive=1)
BEGIN SELECT 1 MsgCode,N'Check visitor name, mobile, employee, purpose and security user.' MsgDesc,CAST(NULL AS INT) PassID,CAST(NULL AS VARCHAR(20)) PassNo; RETURN; END;
INSERT MobileCode_VisitorPass(VisitorName,MobileNo,EmployeeID,Purpose,CreatedBy,PhotoData) VALUES(@VisitorName,@MobileNo,@EmployeeID,@Purpose,@CreatedBy,@PhotoData);
DECLARE @ID INT=SCOPE_IDENTITY(); INSERT MobileCode_VisitorPassHistory(PassID,ActionCode,ActionBy) VALUES(@ID,'REGISTERED',@CreatedBy);
SELECT 0 MsgCode,N'Pass created' MsgDesc,PassID,PassNo FROM MobileCode_VisitorPass WHERE PassID=@ID;
END TRY BEGIN CATCH SELECT 2 MsgCode,ERROR_MESSAGE() MsgDesc,CAST(NULL AS INT) PassID,CAST(NULL AS VARCHAR(20)) PassNo; END CATCH END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_Transition_sp @PassID INT,@Action VARCHAR(25),@UserCode NVARCHAR(50)
AS BEGIN SET NOCOUNT ON; SET XACT_ABORT ON; BEGIN TRY BEGIN TRAN;
DECLARE @Current VARCHAR(25),@EmployeeID INT,@Role VARCHAR(20),@ActorEmployeeID INT,@Next VARCHAR(25);
SELECT @Current=StatusCode,@EmployeeID=EmployeeID FROM MobileCode_VisitorPass WITH(UPDLOCK,HOLDLOCK) WHERE PassID=@PassID;
SELECT @Role=UserRole,@ActorEmployeeID=EmployeeID FROM MobileCode_VisitorUser WHERE UserCode=@UserCode AND IsActive=1;
SET @Next=CASE WHEN @Current='REGISTERED' AND @Action='GATE_IN' AND @Role='SECURITY' THEN 'GATE_IN'
WHEN @Current='GATE_IN' AND @Action='ACCEPT' AND @Role='EMPLOYEE' AND @EmployeeID=@ActorEmployeeID THEN 'ACCEPTED'
WHEN @Current='ACCEPTED' AND @Action='MEETING_START' AND @Role='EMPLOYEE' AND @EmployeeID=@ActorEmployeeID THEN 'MEETING'
WHEN @Current='MEETING' AND @Action='MEETING_END' AND @Role='EMPLOYEE' AND @EmployeeID=@ActorEmployeeID THEN 'MEETING_ENDED'
WHEN @Current='MEETING_ENDED' AND @Action='GATE_OUT' AND @Role='SECURITY' THEN 'GATE_OUT' END;
IF @Next IS NULL BEGIN ROLLBACK; SELECT 1 MsgCode,N'Invalid action, pass state, or user permission.' MsgDesc; RETURN; END;
UPDATE MobileCode_VisitorPass SET StatusCode=@Next,GateInOn=CASE WHEN @Action='GATE_IN' THEN SYSDATETIME() ELSE GateInOn END,AcceptedOn=CASE WHEN @Action='ACCEPT' THEN SYSDATETIME() ELSE AcceptedOn END,MeetingStartOn=CASE WHEN @Action='MEETING_START' THEN SYSDATETIME() ELSE MeetingStartOn END,MeetingEndOn=CASE WHEN @Action='MEETING_END' THEN SYSDATETIME() ELSE MeetingEndOn END,GateOutOn=CASE WHEN @Action='GATE_OUT' THEN SYSDATETIME() ELSE GateOutOn END WHERE PassID=@PassID;
INSERT MobileCode_VisitorPassHistory(PassID,ActionCode,ActionBy) VALUES(@PassID,@Action,@UserCode);
COMMIT; SELECT 0 MsgCode,N'Status updated' MsgDesc,@Next StatusCode;
END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK; SELECT 2 MsgCode,ERROR_MESSAGE() MsgDesc; END CATCH END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_PassList_sp @UserCode NVARCHAR(50)
AS BEGIN SET NOCOUNT ON;
SELECT 0 MsgCode,N'OK' MsgDesc,p.PassID,p.PassNo,p.VisitorName,p.MobileNo,p.Purpose,e.EmployeeName,e.Department,p.StatusCode,p.CreatedOn,p.GateInOn,p.AcceptedOn,p.MeetingStartOn,p.MeetingEndOn,p.GateOutOn,p.PhotoData,CONVERT(VARCHAR(36),p.FeedbackToken) FeedbackToken
FROM MobileCode_VisitorPass p JOIN MobileCode_VisitorEmployee e ON e.EmployeeID=p.EmployeeID JOIN MobileCode_VisitorUser u ON u.UserCode=@UserCode AND u.IsActive=1 WHERE u.UserRole='SECURITY' OR (u.UserRole='EMPLOYEE' AND u.EmployeeID=p.EmployeeID) ORDER BY p.PassID DESC; END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_FeedbackSubmit_sp @Token NVARCHAR(36),@Rating INT,@Remarks NVARCHAR(1000)=NULL
AS BEGIN SET NOCOUNT ON; BEGIN TRY
DECLARE @ID INT; SELECT @ID=PassID FROM MobileCode_VisitorPass WHERE FeedbackToken=TRY_CONVERT(UNIQUEIDENTIFIER,@Token) AND StatusCode='GATE_OUT';
IF @ID IS NULL OR @Rating NOT BETWEEN 1 AND 5 OR EXISTS(SELECT 1 FROM MobileCode_VisitorFeedback WHERE PassID=@ID)
BEGIN SELECT 1 MsgCode,N'Invalid, unfinished, or already submitted feedback.' MsgDesc; RETURN; END;
INSERT MobileCode_VisitorFeedback(PassID,Rating,Remarks) VALUES(@ID,@Rating,@Remarks);
SELECT 0 MsgCode,N'Thank you for your feedback.' MsgDesc;
END TRY BEGIN CATCH SELECT 2 MsgCode,N'Feedback could not be saved.' MsgDesc; END CATCH END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_FeedbackStatus_sp @Token NVARCHAR(36)
AS BEGIN SET NOCOUNT ON;
SELECT CASE WHEN p.PassID IS NULL OR p.StatusCode<>'GATE_OUT' THEN 1 WHEN f.FeedbackID IS NOT NULL THEN 1 ELSE 0 END MsgCode,CASE WHEN p.PassID IS NULL OR p.StatusCode<>'GATE_OUT' THEN N'Feedback not yet available' WHEN f.FeedbackID IS NOT NULL THEN N'Feedback already submitted' ELSE N'Feedback available' END MsgDesc,p.PassNo,p.VisitorName,e.EmployeeName FROM MobileCode_VisitorPass p JOIN MobileCode_VisitorEmployee e ON e.EmployeeID=p.EmployeeID LEFT JOIN MobileCode_VisitorFeedback f ON f.PassID=p.PassID WHERE p.FeedbackToken=TRY_CONVERT(UNIQUEIDENTIFIER,@Token);
END;
GO
/* Seed example pass, ready for gate-in */
IF NOT EXISTS(SELECT 1 FROM MobileCode_VisitorPass WHERE MobileNo='9876543210' AND VisitorName='Demo Visitor')
EXEC MobileCode_Visitor_CreatePass_sp @VisitorName=N'Demo Visitor',@MobileNo=N'9876543210',@EmployeeID=101,@Purpose=N'Project discussion',@CreatedBy=N'security1';
GO
