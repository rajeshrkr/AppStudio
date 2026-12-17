/* =====================================================================
   Visitor Pass - Studio app screens: read procedures and sample visits.
   Run in the Visitor Pass BUSINESS test database AFTER 01, 02, 03 (functional-demo/sql) and 04.
   SQL Server 2016 SP1 or later. Re-runnable. Hand-written.

   Adds (nothing existing is changed):
     MobileCode_Visitor_Dashboard_sp   @UserCode                       -> counts for the home screens
     MobileCode_Visitor_PassSearch_sp  @UserCode, @Search, @Filter     -> visitor list (security: all, employee: own)
     MobileCode_Visitor_PassGet_sp     @PassID, @UserCode, @PublicBaseUrl
                                       -> result set 1: pass details, photo, what to do next, which buttons to show,
                                          route, navigation / feedback links
                                          result set 2: timeline (pass history)
     MobileCode_VisitorPhoto (table)   visitor photos uploaded by the app (File Upload, base64)
     MobileCode_Visitor_PhotoSave_sp   @Content, @FileName, @ContentType  -> PhotoID
     MobileCode_Visitor_GateIn_sp      @PassID, @PhotoID, @UserCode
                                       -> Gate In with the visitor photo: checks the photo, stores it on the pass
                                          (PhotoData) and runs MobileCode_Visitor_Transition_sp 'GATE_IN'
     Routes from the North Gate (02 has routes from the Main Gate only).
     Sample visits for today in every status (once; skipped when the sample names already exist).

   The status changes stay in the tested procedures from 01 / 02: CreatePass, AssignNavigation, Transition,
   FeedbackSubmit (GateIn_sp adds the photo check in front of Transition). Every procedure returns MsgCode (0 = OK, 1 = business rule) and MsgDesc.
   ===================================================================== */
SET NOCOUNT ON;
GO

/* ---------- North Gate routes: (85,10) -> north road (y=20) -> the building ---------- */
DECLARE @M INT = (SELECT TOP 1 MapID FROM MobileCode_VisitorFactoryMap WHERE MapName = N'Demo Factory');
DECLARE @N INT = (SELECT TOP 1 GateID FROM MobileCode_VisitorGate WHERE GateName = N'North Gate' AND MapID = @M);
IF @N IS NOT NULL
    INSERT MobileCode_VisitorRoute (GateID, LocationID, RoutePoints, Instructions)
    SELECT @N, l.LocationID,
           CONCAT('[[85,10],[85,20],[', CONVERT(VARCHAR(20), CONVERT(DECIMAL(6,1), l.PosX)), ',20],[',
                  CONVERT(VARCHAR(20), CONVERT(DECIMAL(6,1), l.PosX)), ',', CONVERT(VARCHAR(20), CONVERT(DECIMAL(6,1), l.PosY)), ']]'),
           N'From the North Gate walk along the north road, then follow the marked walkway; obey safety signs.'
    FROM MobileCode_VisitorLocation l
    WHERE l.MapID = @M
      AND NOT EXISTS (SELECT 1 FROM MobileCode_VisitorRoute r WHERE r.GateID = @N AND r.LocationID = l.LocationID);
GO

/* ---------- Visitor photos (File Upload -> PhotoSave_sp -> PhotoID -> GateIn_sp) ---------- */
IF OBJECT_ID('MobileCode_VisitorPhoto', 'U') IS NULL
CREATE TABLE MobileCode_VisitorPhoto (
    PhotoID       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCode_VisitorPhoto PRIMARY KEY,
    FileName      NVARCHAR(200)     NOT NULL,
    ContentType   NVARCHAR(100)     NOT NULL,
    ContentBase64 NVARCHAR(MAX)     NOT NULL,
    PassID        INT               NULL,           -- set at Gate In; a photo is used for one pass only
    UploadedOn    DATETIME2         NOT NULL CONSTRAINT DF_MobileCode_VisitorPhoto_On DEFAULT SYSDATETIME()
);
GO

CREATE OR ALTER PROCEDURE MobileCode_Visitor_PhotoSave_sp
    @Content     NVARCHAR(MAX),
    @FileName    NVARCHAR(200),
    @ContentType NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Type NVARCHAR(100) = LOWER(LTRIM(RTRIM(ISNULL(@ContentType, N''))));
    IF @Type NOT IN (N'image/jpeg', N'image/jpg', N'image/png', N'image/webp')
    BEGIN
        SELECT 1 AS MsgCode, N'Use a JPG, PNG or WebP photo.' AS MsgDesc, CAST(NULL AS INT) AS PhotoID;
        RETURN;
    END;
    IF @Content IS NULL OR LEN(@Content) < 100 OR @Content LIKE N'%[^A-Za-z0-9+/=' + NCHAR(13) + NCHAR(10) + N']%'
    BEGIN
        SELECT 1 AS MsgCode, N'The photo could not be read. Take it again.' AS MsgDesc, CAST(NULL AS INT) AS PhotoID;
        RETURN;
    END;
    IF LEN(@Content) > 2800000   -- about 2 MB
    BEGIN
        SELECT 1 AS MsgCode, N'The photo is too large (2 MB at most).' AS MsgDesc, CAST(NULL AS INT) AS PhotoID;
        RETURN;
    END;
    INSERT MobileCode_VisitorPhoto (FileName, ContentType, ContentBase64)
    VALUES (LEFT(ISNULL(NULLIF(LTRIM(RTRIM(@FileName)), N''), N'photo.jpg'), 200), CASE WHEN @Type = N'image/jpg' THEN N'image/jpeg' ELSE @Type END, @Content);
    SELECT 0 AS MsgCode, N'Photo saved.' AS MsgDesc, CAST(SCOPE_IDENTITY() AS INT) AS PhotoID;
END;
GO

/* Gate In with the visitor photo. The same rules as Transition_sp (security user, REGISTERED, route assigned),
   plus: the photo exists and is not used by another pass. Then Transition_sp does the status change. */
CREATE OR ALTER PROCEDURE MobileCode_Visitor_GateIn_sp
    @PassID   INT,
    @PhotoID  INT,
    @UserCode NVARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM MobileCode_VisitorUser WHERE UserCode = @UserCode AND UserRole = 'SECURITY' AND IsActive = 1)
    BEGIN
        SELECT 1 AS MsgCode, N'Only the security desk can confirm Gate In.' AS MsgDesc;
        RETURN;
    END;
    IF NOT EXISTS (SELECT 1 FROM MobileCode_VisitorPass WHERE PassID = @PassID AND StatusCode = 'REGISTERED')
    BEGIN
        SELECT 1 AS MsgCode, N'This visitor has already checked in, or the pass was not found.' AS MsgDesc;
        RETURN;
    END;
    IF EXISTS (SELECT 1 FROM MobileCode_VisitorPass WHERE PassID = @PassID AND (GateID IS NULL OR LocationID IS NULL))
    BEGIN
        SELECT 1 AS MsgCode, N'Assign the entry gate and the destination first.' AS MsgDesc;
        RETURN;
    END;
    IF @PhotoID IS NULL OR NOT EXISTS (SELECT 1 FROM MobileCode_VisitorPhoto WHERE PhotoID = @PhotoID AND (PassID IS NULL OR PassID = @PassID))
    BEGIN
        SELECT 1 AS MsgCode, N'Take the visitor photo before Gate In.' AS MsgDesc;
        RETURN;
    END;
    UPDATE ph SET PassID = @PassID FROM MobileCode_VisitorPhoto ph WHERE ph.PhotoID = @PhotoID;
    UPDATE p SET PhotoData = N'data:' + ph.ContentType + N';base64,' + ph.ContentBase64
    FROM MobileCode_VisitorPass p JOIN MobileCode_VisitorPhoto ph ON ph.PhotoID = @PhotoID
    WHERE p.PassID = @PassID;
    EXEC MobileCode_Visitor_Transition_sp @PassID = @PassID, @Action = 'GATE_IN', @UserCode = @UserCode;
END;
GO

/* ---------- Dashboard: counts for today (security: every pass, employee: own visitors) ---------- */
CREATE OR ALTER PROCEDURE MobileCode_Visitor_Dashboard_sp
    @UserCode NVARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Role VARCHAR(20), @EmpID INT, @Name NVARCHAR(120);
    SELECT @Role = UserRole, @EmpID = EmployeeID, @Name = DisplayName
    FROM MobileCode_VisitorUser WHERE UserCode = @UserCode AND IsActive = 1;
    IF @Role IS NULL
    BEGIN
        SELECT 1 AS MsgCode, N'Your session has ended. Sign in again.' AS MsgDesc;
        RETURN;
    END;

    DECLARE @Today DATE = CONVERT(DATE, SYSDATETIME());
    DECLARE @Hour INT = DATEPART(HOUR, SYSDATETIME());

    SELECT 0 AS MsgCode, N'OK' AS MsgDesc,
           CONCAT(CASE WHEN @Hour < 12 THEN N'Good morning, ' WHEN @Hour < 17 THEN N'Good afternoon, ' ELSE N'Good evening, ' END, @Name) AS Greeting,
           FORMAT(SYSDATETIME(), 'dddd, dd MMM yyyy') AS TodayText,
           CASE @Role WHEN 'SECURITY' THEN N'Security desk' ELSE N'Employee' END AS RoleText,
           SUM(CASE WHEN p.StatusCode = 'REGISTERED' THEN 1 ELSE 0 END) AS ExpectedCount,
           SUM(CASE WHEN p.StatusCode = 'GATE_IN' THEN 1 ELSE 0 END) AS ArrivingCount,
           SUM(CASE WHEN p.StatusCode IN ('GATE_IN', 'ACCEPTED', 'MEETING', 'MEETING_ENDED') THEN 1 ELSE 0 END) AS OnSiteCount,
           SUM(CASE WHEN p.StatusCode IN ('ACCEPTED', 'MEETING') THEN 1 ELSE 0 END) AS InMeetingCount,
           SUM(CASE WHEN p.StatusCode = 'MEETING_ENDED' THEN 1 ELSE 0 END) AS ReadyToLeaveCount,
           SUM(CASE WHEN p.StatusCode = 'GATE_OUT' AND CONVERT(DATE, p.GateOutOn) = @Today THEN 1 ELSE 0 END) AS CheckedOutTodayCount
    FROM (SELECT 1 AS One) x
    LEFT JOIN MobileCode_VisitorPass p
           ON (@Role = 'SECURITY' OR p.EmployeeID = @EmpID)
          AND (p.StatusCode <> 'GATE_OUT' OR CONVERT(DATE, p.GateOutOn) = @Today);
END;
GO

/* ---------- Visitor list with search and filter ---------- */
CREATE OR ALTER PROCEDURE MobileCode_Visitor_PassSearch_sp
    @UserCode NVARCHAR(50),
    @Search   NVARCHAR(100) = NULL,
    @Filter   VARCHAR(20)   = 'ACTIVE'      -- ACTIVE, EXPECTED, ONSITE, OUT, ALL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Role VARCHAR(20), @EmpID INT;
    SELECT @Role = UserRole, @EmpID = EmployeeID FROM MobileCode_VisitorUser WHERE UserCode = @UserCode AND IsActive = 1;
    IF @Role IS NULL
    BEGIN
        SELECT 1 AS MsgCode, N'Your session has ended. Sign in again.' AS MsgDesc;
        RETURN;
    END;
    DECLARE @S NVARCHAR(100) = NULLIF(LTRIM(RTRIM(@Search)), N'');
    DECLARE @F VARCHAR(20) = UPPER(ISNULL(NULLIF(LTRIM(RTRIM(@Filter)), ''), 'ACTIVE'));
    DECLARE @Today DATE = CONVERT(DATE, SYSDATETIME());

    SELECT TOP (100)
           0 AS MsgCode, N'OK' AS MsgDesc,
           p.PassID, p.PassNo, p.VisitorName,
           CASE WHEN @Role = 'SECURITY' THEN CONCAT(N'Host: ', e.EmployeeName, N' (', e.Department, N')') ELSE p.Purpose END AS SubTitle,
           CASE WHEN @Role = 'SECURITY' THEN CONCAT(p.PassNo, N' - ', p.Purpose) ELSE CONCAT(p.PassNo, N' - ', ISNULL(l.LocationName, N'Destination not set')) END AS InfoText,
           CASE p.StatusCode WHEN 'REGISTERED' THEN N'Registered' WHEN 'GATE_IN' THEN N'Checked in' WHEN 'ACCEPTED' THEN N'With host'
                WHEN 'MEETING' THEN N'In meeting' WHEN 'MEETING_ENDED' THEN N'Ready to leave' WHEN 'GATE_OUT' THEN N'Checked out' ELSE p.StatusCode END AS StatusText,
           CASE WHEN p.StatusCode = 'GATE_OUT' THEN CONCAT(N'Out ', FORMAT(p.GateOutOn, 'hh:mm tt'))
                WHEN p.GateInOn IS NOT NULL THEN CONCAT(N'In ', FORMAT(p.GateInOn, 'hh:mm tt'))
                WHEN CONVERT(DATE, p.CreatedOn) = @Today THEN FORMAT(p.CreatedOn, 'hh:mm tt')
                ELSE FORMAT(p.CreatedOn, 'dd MMM') END AS TimeText,
           p.StatusCode
    FROM MobileCode_VisitorPass p
    JOIN MobileCode_VisitorEmployee e ON e.EmployeeID = p.EmployeeID
    LEFT JOIN MobileCode_VisitorLocation l ON l.LocationID = p.LocationID
    WHERE (@Role = 'SECURITY' OR p.EmployeeID = @EmpID)
      AND (@F = 'ALL'
           OR (@F = 'ACTIVE' AND p.StatusCode <> 'GATE_OUT')
           OR (@F = 'EXPECTED' AND p.StatusCode = 'REGISTERED')
           OR (@F = 'ONSITE' AND p.StatusCode IN ('GATE_IN', 'ACCEPTED', 'MEETING', 'MEETING_ENDED'))
           OR (@F = 'OUT' AND p.StatusCode = 'GATE_OUT'))
      AND (@S IS NULL OR p.VisitorName LIKE N'%' + @S + N'%' OR p.MobileNo LIKE N'%' + @S + N'%'
           OR p.PassNo LIKE N'%' + @S + N'%' OR e.EmployeeName LIKE N'%' + @S + N'%')
    ORDER BY CASE p.StatusCode WHEN 'MEETING_ENDED' THEN 1 WHEN 'GATE_IN' THEN 2 WHEN 'REGISTERED' THEN 3
                               WHEN 'ACCEPTED' THEN 4 WHEN 'MEETING' THEN 5 ELSE 6 END,
             p.PassID DESC;
END;
GO

/* ---------- One pass: details, next step, buttons, route, links; then the timeline ---------- */
CREATE OR ALTER PROCEDURE MobileCode_Visitor_PassGet_sp
    @PassID        INT,
    @UserCode      NVARCHAR(50),
    @PublicBaseUrl NVARCHAR(200) = NULL     -- public HTTPS site of the visitor pages, e.g. https://visitor.example.com
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Role VARCHAR(20), @EmpID INT;
    SELECT @Role = UserRole, @EmpID = EmployeeID FROM MobileCode_VisitorUser WHERE UserCode = @UserCode AND IsActive = 1;
    IF @Role IS NULL OR NOT EXISTS (SELECT 1 FROM MobileCode_VisitorPass WHERE PassID = @PassID AND (@Role = 'SECURITY' OR EmployeeID = @EmpID))
    BEGIN
        SELECT 1 AS MsgCode, N'Visitor pass not found.' AS MsgDesc;
        SELECT TOP (0) 0 AS StepNo, N'' AS StepName, N'' AS StepText, N'' AS StepTime;
        RETURN;
    END;

    DECLARE @Base NVARCHAR(200) = ISNULL(NULLIF(LTRIM(RTRIM(@PublicBaseUrl)), N''), N'https://visitor.example.com');
    WHILE RIGHT(@Base, 1) = N'/' SET @Base = LEFT(@Base, LEN(@Base) - 1);
    IF @Base NOT LIKE N'https://%' SET @Base = N'https://visitor.example.com';
    DECLARE @Now DATETIME2 = SYSDATETIME();
    DECLARE @Sec BIT = CASE WHEN @Role = 'SECURITY' THEN 1 ELSE 0 END;

    SELECT 0 AS MsgCode, N'OK' AS MsgDesc,
           x.PassID, x.PassNo, x.VisitorName, x.MobileNo, x.Purpose, x.EmployeeName,
           CONCAT(x.EmployeeName, N' - ', x.Department) AS HostText,
           x.StatusCode, x.StatusText,
           CASE x.StatusCode
                WHEN 'REGISTERED' THEN CASE WHEN @Sec = 1 THEN N'Check the visitor''s ID and take their photo, then confirm Gate In. The navigation link becomes active at Gate In.'
                                            ELSE N'Your visitor is registered and expected at the gate.' END
                WHEN 'GATE_IN' THEN CASE WHEN @Sec = 1 THEN CONCAT(N'Checked in. The visitor is on the way to ', x.LocationName, N'; waiting for the host to accept.')
                                         ELSE CONCAT(N'Your visitor checked in at ', x.GateName, N' and is on the way to ', x.LocationName, N'. Accept when you meet them.') END
                WHEN 'ACCEPTED' THEN CASE WHEN @Sec = 1 THEN N'The host has met the visitor. The navigation link is now closed.'
                                          ELSE N'You have met your visitor. Start the meeting when you begin.' END
                WHEN 'MEETING' THEN CASE WHEN @Sec = 1 THEN N'Meeting in progress.'
                                         ELSE N'Meeting in progress. End it when you are done; Security will check the visitor out.' END
                WHEN 'MEETING_ENDED' THEN CASE WHEN @Sec = 1 THEN N'The meeting is over. Collect the visitor pass and confirm Gate Out.'
                                               ELSE N'Meeting ended. Security will check the visitor out at the gate.' END
                WHEN 'GATE_OUT' THEN CONCAT(N'Checked out at ', FORMAT(x.GateOutOn, 'hh:mm tt'), N'.',
                                            CASE WHEN x.Rating IS NOT NULL THEN N' Thank you - feedback received.' ELSE N'' END)
                ELSE N'' END AS NextStepText,
           CONCAT(FORMAT(x.CreatedOn, 'dd MMM yyyy, hh:mm tt'), N' by ', ISNULL(cu.DisplayName, x.CreatedBy)) AS RegisteredText,
           x.GateName, x.LocationName,
           x.PhotoData AS PhotoUri,
           CONVERT(BIT, CASE WHEN x.PhotoData LIKE N'data:image/%' THEN 1 ELSE 0 END) AS ShowPhoto,
           CASE WHEN x.PhotoData LIKE N'data:image/%' THEN N'Photo taken at Gate In' ELSE N'No photo' END AS PhotoText,
           CASE WHEN x.GateName IS NULL THEN N'Route not assigned' ELSE CONCAT(x.GateName, N' to ', x.LocationName) END AS RouteText,
           x.RoutePoints, x.Instructions,
           CONVERT(BIT, CASE WHEN x.RoutePoints IS NOT NULL THEN 1 ELSE 0 END) AS ShowRoute,
           CONVERT(BIT, CASE WHEN @Sec = 1 AND x.StatusCode = 'REGISTERED' AND x.GateID IS NOT NULL THEN 1 ELSE 0 END) AS CanGateIn,
           CONVERT(BIT, CASE WHEN @Sec = 0 AND x.StatusCode = 'GATE_IN' THEN 1 ELSE 0 END) AS CanAccept,
           CONVERT(BIT, CASE WHEN @Sec = 0 AND x.StatusCode = 'ACCEPTED' THEN 1 ELSE 0 END) AS CanStartMeeting,
           CONVERT(BIT, CASE WHEN @Sec = 0 AND x.StatusCode = 'MEETING' THEN 1 ELSE 0 END) AS CanEndMeeting,
           CONVERT(BIT, CASE WHEN @Sec = 1 AND x.StatusCode = 'MEETING_ENDED' THEN 1 ELSE 0 END) AS CanGateOut,
           CONVERT(BIT, CASE WHEN x.NavActive = 1 AND @Sec = 1 THEN 1 ELSE 0 END) AS ShowNavigationQr,
           CASE WHEN x.NavActive = 1 AND @Sec = 1 THEN CONCAT(@Base, N'/visitor/navigation?token=', CONVERT(VARCHAR(36), x.NavigationToken)) END AS NavigationLink,
           CONVERT(BIT, CASE WHEN x.FeedbackActive = 1 AND @Sec = 1 THEN 1 ELSE 0 END) AS ShowFeedback,
           CASE WHEN x.FeedbackActive = 1 AND @Sec = 1 THEN CONCAT(@Base, N'/visitor/feedback?token=', CONVERT(VARCHAR(36), x.FeedbackToken)) END AS FeedbackLink,
           CASE WHEN x.FeedbackActive = 1 AND @Sec = 1 THEN CONVERT(VARCHAR(36), x.FeedbackToken) END AS FeedbackToken,
           CASE WHEN x.Rating IS NOT NULL THEN CONCAT(N'Visitor feedback: ', x.Rating, N' / 5', CASE WHEN x.Remarks IS NOT NULL THEN CONCAT(N' - "', x.Remarks, N'"') ELSE N'' END) END AS FeedbackText,
           CONVERT(BIT, CASE WHEN x.Rating IS NOT NULL THEN 1 ELSE 0 END) AS ShowFeedbackText
    FROM (
        SELECT p.PassID, p.PassNo, p.VisitorName, p.MobileNo, p.Purpose, p.StatusCode, p.CreatedOn, p.CreatedBy, p.GateOutOn, p.PhotoData,
               p.GateID, p.NavigationToken, p.FeedbackToken, e.EmployeeName, e.Department,
               g.GateName, l.LocationName, r.RoutePoints, r.Instructions, f.Rating, f.Remarks,
               CASE p.StatusCode WHEN 'REGISTERED' THEN N'Registered' WHEN 'GATE_IN' THEN N'Checked in' WHEN 'ACCEPTED' THEN N'With host'
                    WHEN 'MEETING' THEN N'In meeting' WHEN 'MEETING_ENDED' THEN N'Ready to leave' WHEN 'GATE_OUT' THEN N'Checked out' ELSE p.StatusCode END AS StatusText,
               CASE WHEN p.StatusCode = 'GATE_IN' AND p.NavigationToken IS NOT NULL AND p.NavigationExpiresOn > @Now THEN 1 ELSE 0 END AS NavActive,
               CASE WHEN p.StatusCode = 'GATE_OUT' AND p.FeedbackExpiresOn > @Now AND f.FeedbackID IS NULL THEN 1 ELSE 0 END AS FeedbackActive
        FROM MobileCode_VisitorPass p
        JOIN MobileCode_VisitorEmployee e ON e.EmployeeID = p.EmployeeID
        LEFT JOIN MobileCode_VisitorGate g ON g.GateID = p.GateID
        LEFT JOIN MobileCode_VisitorLocation l ON l.LocationID = p.LocationID
        LEFT JOIN MobileCode_VisitorRoute r ON r.GateID = p.GateID AND r.LocationID = p.LocationID AND r.IsActive = 1
        LEFT JOIN MobileCode_VisitorFeedback f ON f.PassID = p.PassID
        WHERE p.PassID = @PassID
    ) x
    LEFT JOIN MobileCode_VisitorUser cu ON cu.UserCode = x.CreatedBy;

    /* Timeline: one row per history entry, then the feedback. */
    SELECT ROW_NUMBER() OVER (ORDER BY t.ActionOn, t.Seq) AS StepNo, t.StepName, t.StepText,
           FORMAT(t.ActionOn, 'dd MMM, hh:mm tt') AS StepTime
    FROM (
        SELECT h.ActionOn, h.HistoryID AS Seq,
               CASE h.ActionCode WHEN 'REGISTERED' THEN N'Registered' WHEN 'NAVIGATION_ASSIGNED' THEN N'Route assigned'
                    WHEN 'GATE_IN' THEN N'Checked in at the gate' WHEN 'ACCEPT' THEN N'Met the host' WHEN 'MEETING_START' THEN N'Meeting started'
                    WHEN 'MEETING_END' THEN N'Meeting ended' WHEN 'GATE_OUT' THEN N'Checked out' ELSE h.ActionCode END AS StepName,
               CONCAT(N'By ', ISNULL(u.DisplayName, h.ActionBy)) AS StepText
        FROM MobileCode_VisitorPassHistory h
        LEFT JOIN MobileCode_VisitorUser u ON u.UserCode = h.ActionBy
        WHERE h.PassID = @PassID
        UNION ALL
        SELECT f.SubmittedOn, 2147483647, N'Feedback received', CONCAT(f.Rating, N' / 5 stars')
        FROM MobileCode_VisitorFeedback f WHERE f.PassID = @PassID
    ) t
    ORDER BY StepNo;
END;
GO

/* ---------- Sample visits for today (once) ---------- */
IF NOT EXISTS (SELECT 1 FROM MobileCode_VisitorPass WHERE VisitorName = N'Suresh Babu' AND MobileNo = N'9840012345')
BEGIN
    DECLARE @Map INT = (SELECT TOP 1 MapID FROM MobileCode_VisitorFactoryMap WHERE MapName = N'Demo Factory');
    DECLARE @Main INT = (SELECT TOP 1 GateID FROM MobileCode_VisitorGate WHERE GateName = N'Main Gate' AND MapID = @Map);
    DECLARE @Admin INT = (SELECT TOP 1 LocationID FROM MobileCode_VisitorLocation WHERE LocationName = N'Administration Block' AND MapID = @Map);
    DECLARE @Prod INT = (SELECT TOP 1 LocationID FROM MobileCode_VisitorLocation WHERE LocationName = N'Production Block A' AND MapID = @Map);
    DECLARE @HR INT = (SELECT TOP 1 LocationID FROM MobileCode_VisitorLocation WHERE LocationName = N'HR Office' AND MapID = @Map);
    DECLARE @Hall INT = (SELECT TOP 1 LocationID FROM MobileCode_VisitorLocation WHERE LocationName = N'Conference Hall' AND MapID = @Map);
    DECLARE @T DATETIME2 = SYSDATETIME();
    DECLARE @Ids TABLE (Name NVARCHAR(120), PassID INT);

    INSERT MobileCode_VisitorPass (VisitorName, MobileNo, EmployeeID, Purpose, StatusCode, CreatedBy, CreatedOn, GateInOn, AcceptedOn, MeetingStartOn, MeetingEndOn, GateOutOn,
                                   GateID, LocationID, NavigationToken, NavigationExpiresOn, FeedbackExpiresOn)
    OUTPUT inserted.VisitorName, inserted.PassID INTO @Ids
    VALUES
      (N'Rahul Verma',       N'9876501234', 101, N'Product demo',               'REGISTERED',    N'security1', DATEADD(MINUTE, -5, @T),   NULL, NULL, NULL, NULL, NULL, @Main, @Admin, NEWID(), NULL, NULL),
      (N'Suresh Babu',       N'9840012345', 101, N'Vendor meeting - laptops',   'GATE_IN',       N'security1', DATEADD(MINUTE, -32, @T),  DATEADD(MINUTE, -25, @T), NULL, NULL, NULL, NULL, @Main, @Admin, NEWID(), DATEADD(HOUR, 8, DATEADD(MINUTE, -25, @T)), NULL),
      (N'Lakshmi Narayanan', N'9003456789', 102, N'Audit documents',            'MEETING',       N'security1', DATEADD(MINUTE, -70, @T),  DATEADD(MINUTE, -62, @T), DATEADD(MINUTE, -50, @T), DATEADD(MINUTE, -45, @T), NULL, NULL, @Main, @Hall, NEWID(), DATEADD(MINUTE, -50, @T), NULL),
      (N'Arjun Mehta',       N'9123456780', 103, N'Interview - Java developer', 'MEETING_ENDED', N'security1', DATEADD(MINUTE, -120, @T), DATEADD(MINUTE, -110, @T), DATEADD(MINUTE, -100, @T), DATEADD(MINUTE, -95, @T), DATEADD(MINUTE, -10, @T), NULL, @Main, @HR, NEWID(), DATEADD(MINUTE, -100, @T), NULL),
      (N'Fatima Sheikh',     N'9988776655', 101, N'Machine service visit',      'GATE_OUT',      N'security1', DATEADD(MINUTE, -240, @T), DATEADD(MINUTE, -230, @T), DATEADD(MINUTE, -220, @T), DATEADD(MINUTE, -215, @T), DATEADD(MINUTE, -140, @T), DATEADD(MINUTE, -130, @T), @Main, @Prod, NEWID(), DATEADD(MINUTE, -220, @T), DATEADD(DAY, 7, DATEADD(MINUTE, -130, @T)));

    /* History: who did what, at the same times (hosts sign in as emp<EmployeeID>). */
    INSERT MobileCode_VisitorPassHistory (PassID, ActionCode, ActionBy, ActionOn)
    SELECT i.PassID, s.ActionCode, s.ActionBy, s.ActionOn
    FROM @Ids i
    JOIN MobileCode_VisitorPass p ON p.PassID = i.PassID
    CROSS APPLY (VALUES
        (1, 'REGISTERED', N'security1', p.CreatedOn),
        (2, 'NAVIGATION_ASSIGNED', N'security1', DATEADD(SECOND, 30, p.CreatedOn)),
        (3, 'GATE_IN', N'security1', p.GateInOn),
        (4, 'ACCEPT', CONCAT(N'emp', p.EmployeeID), p.AcceptedOn),
        (5, 'MEETING_START', CONCAT(N'emp', p.EmployeeID), p.MeetingStartOn),
        (6, 'MEETING_END', CONCAT(N'emp', p.EmployeeID), p.MeetingEndOn),
        (7, 'GATE_OUT', N'security1', p.GateOutOn)) s(Seq, ActionCode, ActionBy, ActionOn)
    WHERE s.ActionOn IS NOT NULL
    ORDER BY i.PassID, s.Seq;

    INSERT MobileCode_VisitorFeedback (PassID, Rating, Remarks, SubmittedOn)
    SELECT PassID, 5, N'Quick entry and clear directions.', DATEADD(MINUTE, -125, @T) FROM @Ids WHERE Name = N'Fatima Sheikh';
    UPDATE MobileCode_VisitorPass SET FeedbackExpiresOn = DATEADD(MINUTE, -125, @T)
    WHERE PassID IN (SELECT PassID FROM @Ids WHERE Name = N'Fatima Sheikh');
END;
GO
