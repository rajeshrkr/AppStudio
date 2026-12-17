/* Increment 81. Execute AFTER 01_VisitorPass_Demo.sql. SQL Server 2016+. TEST DB only. */
SET NOCOUNT ON;
GO
IF OBJECT_ID('MobileCode_VisitorFactoryMap','U') IS NULL
CREATE TABLE MobileCode_VisitorFactoryMap(MapID INT IDENTITY PRIMARY KEY,MapName NVARCHAR(100) NOT NULL,ImageUrl NVARCHAR(1000) NOT NULL,IsActive BIT NOT NULL DEFAULT 1);
IF OBJECT_ID('MobileCode_VisitorGate','U') IS NULL
CREATE TABLE MobileCode_VisitorGate(GateID INT IDENTITY PRIMARY KEY,GateName NVARCHAR(120) NOT NULL,MapID INT NOT NULL,PosX DECIMAL(6,3) NOT NULL,PosY DECIMAL(6,3) NOT NULL,IsActive BIT NOT NULL DEFAULT 1);
IF OBJECT_ID('MobileCode_VisitorLocation','U') IS NULL
CREATE TABLE MobileCode_VisitorLocation(LocationID INT IDENTITY PRIMARY KEY,LocationName NVARCHAR(120) NOT NULL,MapID INT NOT NULL,PosX DECIMAL(6,3) NOT NULL,PosY DECIMAL(6,3) NOT NULL,IsActive BIT NOT NULL DEFAULT 1);
IF OBJECT_ID('MobileCode_VisitorRoute','U') IS NULL
CREATE TABLE MobileCode_VisitorRoute(RouteID INT IDENTITY PRIMARY KEY,GateID INT NOT NULL,LocationID INT NOT NULL,RoutePoints NVARCHAR(MAX) NOT NULL,Instructions NVARCHAR(1000) NULL,IsActive BIT NOT NULL DEFAULT 1,CONSTRAINT UQ_VisitorRoute UNIQUE(GateID,LocationID));
IF COL_LENGTH('MobileCode_VisitorPass','GateID') IS NULL ALTER TABLE MobileCode_VisitorPass ADD GateID INT NULL;
IF COL_LENGTH('MobileCode_VisitorPass','LocationID') IS NULL ALTER TABLE MobileCode_VisitorPass ADD LocationID INT NULL;
IF COL_LENGTH('MobileCode_VisitorPass','NavigationToken') IS NULL ALTER TABLE MobileCode_VisitorPass ADD NavigationToken UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('MobileCode_VisitorPass','NavigationExpiresOn') IS NULL ALTER TABLE MobileCode_VisitorPass ADD NavigationExpiresOn DATETIME2 NULL;
IF COL_LENGTH('MobileCode_VisitorPass','FeedbackExpiresOn') IS NULL ALTER TABLE MobileCode_VisitorPass ADD FeedbackExpiresOn DATETIME2 NULL;
GO
IF NOT EXISTS(SELECT 1 FROM MobileCode_VisitorFactoryMap WHERE MapName='Demo Factory')
INSERT MobileCode_VisitorFactoryMap(MapName,ImageUrl) VALUES(N'Demo Factory',N'/visitor-assets/factory-map-demo.svg');
DECLARE @M INT=(SELECT TOP 1 MapID FROM MobileCode_VisitorFactoryMap WHERE MapName='Demo Factory');
IF NOT EXISTS(SELECT 1 FROM MobileCode_VisitorGate WHERE GateName='Main Gate' AND MapID=@M)
INSERT MobileCode_VisitorGate(GateName,MapID,PosX,PosY) VALUES(N'Main Gate',@M,10,85),(N'North Gate',@M,85,10);
IF NOT EXISTS(SELECT 1 FROM MobileCode_VisitorLocation WHERE LocationName='Administration Block' AND MapID=@M)
INSERT MobileCode_VisitorLocation(LocationName,MapID,PosX,PosY) VALUES(N'Administration Block',@M,42,35),(N'Production Block A',@M,78,32),(N'HR Office',@M,30,60),(N'Conference Hall',@M,65,62);
DECLARE @G INT=(SELECT TOP 1 GateID FROM MobileCode_VisitorGate WHERE GateName='Main Gate' AND MapID=@M);
INSERT MobileCode_VisitorRoute(GateID,LocationID,RoutePoints,Instructions)
SELECT @G,l.LocationID,CONCAT('[[10,85],[20,85],[20,',CONVERT(VARCHAR(20),l.PosY),'],[',CONVERT(VARCHAR(20),l.PosX),',',CONVERT(VARCHAR(20),l.PosY),']]'),N'Follow marked internal pedestrian route; obey safety signs.'
FROM MobileCode_VisitorLocation l WHERE l.MapID=@M AND NOT EXISTS(SELECT 1 FROM MobileCode_VisitorRoute r WHERE r.GateID=@G AND r.LocationID=l.LocationID);
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_NavigationMasters_sp
AS BEGIN SET NOCOUNT ON;
SELECT GateID,GateName,MapID FROM MobileCode_VisitorGate WHERE IsActive=1;
SELECT LocationID,LocationName,MapID FROM MobileCode_VisitorLocation WHERE IsActive=1;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_AssignNavigation_sp @PassID INT,@GateID INT,@LocationID INT,@UserCode NVARCHAR(50)
AS BEGIN SET NOCOUNT ON; SET XACT_ABORT ON; BEGIN TRY BEGIN TRAN;
IF NOT EXISTS(SELECT 1 FROM MobileCode_VisitorUser WHERE UserCode=@UserCode AND UserRole='SECURITY' AND IsActive=1)
OR NOT EXISTS(SELECT 1 FROM MobileCode_VisitorRoute r JOIN MobileCode_VisitorGate g ON g.GateID=r.GateID JOIN MobileCode_VisitorLocation l ON l.LocationID=r.LocationID AND l.MapID=g.MapID WHERE r.GateID=@GateID AND r.LocationID=@LocationID AND r.IsActive=1 AND g.IsActive=1 AND l.IsActive=1)
OR NOT EXISTS(SELECT 1 FROM MobileCode_VisitorPass WITH(UPDLOCK,HOLDLOCK) WHERE PassID=@PassID AND StatusCode IN ('REGISTERED','GATE_IN'))
BEGIN ROLLBACK; SELECT 1 MsgCode,N'Invalid security user, route, or pass state.' MsgDesc; RETURN; END;
UPDATE MobileCode_VisitorPass SET GateID=@GateID,LocationID=@LocationID,NavigationToken=NEWID(),NavigationExpiresOn=CASE WHEN StatusCode='GATE_IN' THEN DATEADD(HOUR,8,SYSDATETIME()) ELSE NULL END WHERE PassID=@PassID;
INSERT MobileCode_VisitorPassHistory(PassID,ActionCode,ActionBy) VALUES(@PassID,'NAVIGATION_ASSIGNED',@UserCode);
COMMIT;
SELECT 0 MsgCode,N'Navigation assigned' MsgDesc,CONVERT(VARCHAR(36),NavigationToken) NavigationToken FROM MobileCode_VisitorPass WHERE PassID=@PassID;
END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK; SELECT 2 MsgCode,N'Could not assign navigation.' MsgDesc; END CATCH END;
GO
/* Gate-in activates navigation; acceptance or gate-out revokes it; gate-out activates feedback. */
CREATE OR ALTER PROCEDURE MobileCode_Visitor_Transition_sp @PassID INT,@Action VARCHAR(25),@UserCode NVARCHAR(50)
AS BEGIN SET NOCOUNT ON; SET XACT_ABORT ON; BEGIN TRY BEGIN TRAN;
DECLARE @Current VARCHAR(25),@EmployeeID INT,@Role VARCHAR(20),@ActorEmployeeID INT,@Next VARCHAR(25),@GateID INT,@LocationID INT;
SELECT @Current=StatusCode,@EmployeeID=EmployeeID,@GateID=GateID,@LocationID=LocationID FROM MobileCode_VisitorPass WITH(UPDLOCK,HOLDLOCK) WHERE PassID=@PassID;
SELECT @Role=UserRole,@ActorEmployeeID=EmployeeID FROM MobileCode_VisitorUser WHERE UserCode=@UserCode AND IsActive=1;
SET @Next=CASE WHEN @Current='REGISTERED' AND @Action='GATE_IN' AND @Role='SECURITY' AND @GateID IS NOT NULL AND @LocationID IS NOT NULL THEN 'GATE_IN'
WHEN @Current='GATE_IN' AND @Action='ACCEPT' AND @Role='EMPLOYEE' AND @EmployeeID=@ActorEmployeeID THEN 'ACCEPTED'
WHEN @Current='ACCEPTED' AND @Action='MEETING_START' AND @Role='EMPLOYEE' AND @EmployeeID=@ActorEmployeeID THEN 'MEETING'
WHEN @Current='MEETING' AND @Action='MEETING_END' AND @Role='EMPLOYEE' AND @EmployeeID=@ActorEmployeeID THEN 'MEETING_ENDED'
WHEN @Current='MEETING_ENDED' AND @Action='GATE_OUT' AND @Role='SECURITY' THEN 'GATE_OUT' END;
IF @Next IS NULL BEGIN ROLLBACK; SELECT 1 MsgCode,N'Invalid action, permissions, or missing gate/destination.' MsgDesc; RETURN; END;
UPDATE MobileCode_VisitorPass SET StatusCode=@Next,
GateInOn=CASE WHEN @Action='GATE_IN' THEN SYSDATETIME() ELSE GateInOn END,
AcceptedOn=CASE WHEN @Action='ACCEPT' THEN SYSDATETIME() ELSE AcceptedOn END,
MeetingStartOn=CASE WHEN @Action='MEETING_START' THEN SYSDATETIME() ELSE MeetingStartOn END,
MeetingEndOn=CASE WHEN @Action='MEETING_END' THEN SYSDATETIME() ELSE MeetingEndOn END,
GateOutOn=CASE WHEN @Action='GATE_OUT' THEN SYSDATETIME() ELSE GateOutOn END,
NavigationExpiresOn=CASE WHEN @Action='GATE_IN' THEN DATEADD(HOUR,8,SYSDATETIME()) WHEN @Action IN ('ACCEPT','GATE_OUT') THEN SYSDATETIME() ELSE NavigationExpiresOn END,
FeedbackExpiresOn=CASE WHEN @Action='GATE_OUT' THEN DATEADD(DAY,7,SYSDATETIME()) ELSE FeedbackExpiresOn END
WHERE PassID=@PassID;
INSERT MobileCode_VisitorPassHistory(PassID,ActionCode,ActionBy) VALUES(@PassID,@Action,@UserCode);
COMMIT; SELECT 0 MsgCode,N'Status updated' MsgDesc,@Next StatusCode;
END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK; SELECT 2 MsgCode,N'Could not update status.' MsgDesc; END CATCH END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_NavigationByToken_sp @Token NVARCHAR(36)
AS BEGIN SET NOCOUNT ON;
SELECT CASE WHEN p.StatusCode='GATE_IN' AND p.NavigationExpiresOn>SYSDATETIME() THEN 0 ELSE 1 END MsgCode,
CASE WHEN p.StatusCode='GATE_IN' AND p.NavigationExpiresOn>SYSDATETIME() THEN N'Active' ELSE N'Navigation link expired' END MsgDesc,
CASE WHEN p.StatusCode='GATE_IN' AND p.NavigationExpiresOn>SYSDATETIME() THEN m.ImageUrl END ImageUrl,
CASE WHEN p.StatusCode='GATE_IN' AND p.NavigationExpiresOn>SYSDATETIME() THEN g.GateName END GateName,
CASE WHEN p.StatusCode='GATE_IN' AND p.NavigationExpiresOn>SYSDATETIME() THEN l.LocationName END LocationName,
CASE WHEN p.StatusCode='GATE_IN' AND p.NavigationExpiresOn>SYSDATETIME() THEN r.RoutePoints END RoutePoints,
CASE WHEN p.StatusCode='GATE_IN' AND p.NavigationExpiresOn>SYSDATETIME() THEN r.Instructions END Instructions
FROM MobileCode_VisitorPass p JOIN MobileCode_VisitorGate g ON g.GateID=p.GateID JOIN MobileCode_VisitorLocation l ON l.LocationID=p.LocationID JOIN MobileCode_VisitorFactoryMap m ON m.MapID=g.MapID JOIN MobileCode_VisitorRoute r ON r.GateID=g.GateID AND r.LocationID=l.LocationID
WHERE p.NavigationToken=TRY_CONVERT(UNIQUEIDENTIFIER,@Token);
END;
GO
/* Serializes concurrent submissions; expiry enforced server-side; link becomes unusable on success. */
CREATE OR ALTER PROCEDURE MobileCode_Visitor_FeedbackSubmit_sp @Token NVARCHAR(36),@Rating INT,@Remarks NVARCHAR(1000)=NULL
AS BEGIN SET NOCOUNT ON; SET XACT_ABORT ON; BEGIN TRY BEGIN TRAN;
DECLARE @ID INT;
SELECT @ID=PassID FROM MobileCode_VisitorPass WITH(UPDLOCK,HOLDLOCK) WHERE FeedbackToken=TRY_CONVERT(UNIQUEIDENTIFIER,@Token) AND StatusCode='GATE_OUT' AND FeedbackExpiresOn>SYSDATETIME();
IF @ID IS NULL OR @Rating NOT BETWEEN 1 AND 5 OR EXISTS(SELECT 1 FROM MobileCode_VisitorFeedback WHERE PassID=@ID)
BEGIN ROLLBACK; SELECT 1 MsgCode,N'Feedback link invalid, expired, or already used.' MsgDesc; RETURN; END;
INSERT MobileCode_VisitorFeedback(PassID,Rating,Remarks) VALUES(@ID,@Rating,@Remarks);
UPDATE MobileCode_VisitorPass SET FeedbackExpiresOn=SYSDATETIME() WHERE PassID=@ID;
COMMIT; SELECT 0 MsgCode,N'Thank you for your feedback.' MsgDesc;
END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK; SELECT 2 MsgCode,N'Feedback could not be saved.' MsgDesc; END CATCH END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Visitor_FeedbackStatus_sp @Token NVARCHAR(36)
AS BEGIN SET NOCOUNT ON;
SELECT CASE WHEN p.StatusCode='GATE_OUT' AND p.FeedbackExpiresOn>SYSDATETIME() AND f.FeedbackID IS NULL THEN 0 ELSE 1 END MsgCode,
CASE WHEN f.FeedbackID IS NOT NULL THEN N'Feedback already submitted' WHEN p.StatusCode='GATE_OUT' AND p.FeedbackExpiresOn>SYSDATETIME() THEN N'Feedback available' ELSE N'Feedback link unavailable or expired' END MsgDesc,
CASE WHEN p.StatusCode='GATE_OUT' AND p.FeedbackExpiresOn>SYSDATETIME() AND f.FeedbackID IS NULL THEN p.PassNo END PassNo
FROM MobileCode_VisitorPass p LEFT JOIN MobileCode_VisitorFeedback f ON f.PassID=p.PassID WHERE p.FeedbackToken=TRY_CONVERT(UNIQUEIDENTIFIER,@Token);
END;
GO
