/* =====================================================================================================
   BuildMate Rewards - coupon scan, points and cash wallet sample (loyalty app for masons and contractors)
   Run on the TEST / DEMO database whose procedures the company Generic API runs (not the Studio database).
   Re-runnable: tables are created when missing, procedures are CREATE OR ALTER, sample data is added once.

   Every bag has a coupon (QR code). Scanning it credits points and cash once:
     points -> spent on rewards (catalogue, cart, order)
     cash   -> "Ready to claim"; a claim goes to "Processing" until the back office pays it ("Payment completed").
   Rules (all here, none in the app):
     - a coupon is credited once (the UPDATE that marks it scanned only succeeds while it is unscanned);
       expired and blocked coupons are refused; at most DailyScanLimit scans a day per member
     - claims: at least MinClaim; Aadhaar must be given; without a verified PAN at most YearlyLimitNoPan a
       financial year (Apr-Mar) - the claim is cut to what is left, or refused with "update your PAN"
     - rewards: enough points and stock; at most 5 of one reward in the cart
     - PAN / Aadhaar: format checked here, verified by the back office (or a KYC service on the API server);
       only the last 4 digits of Aadhaar are kept
   Business results come back as MsgCode (0 = OK) and MsgDesc, as the Studio's "Call and check result" expects.
   Identity: every app procedure takes @UserID (the signed-in mobile number) and @DeviceID. The Studio server fills them
   from the app session opened after Member_SignIn_sp (user ID column "UserID"); the app never sends them.
   Demo member: 9876543210 (Parthipan). Demo coupons to scan: BMA900001 ... BMA900050 (also BMB / BMC / BMD).
   ===================================================================================================== */
SET NOCOUNT ON;
GO

/* ------------------------------------------------ Tables ------------------------------------------------ */
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_Config', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_Config (
    ConfigKey   NVARCHAR(40)  NOT NULL CONSTRAINT PK_MobileCodeSample_BM_Config PRIMARY KEY,
    ConfigValue DECIMAL(12,2) NOT NULL,
    Description NVARCHAR(200) NOT NULL
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_Member', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_Member (
    MemberID       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_BM_Member PRIMARY KEY,
    Mobile         NVARCHAR(15)  NOT NULL CONSTRAINT UQ_MobileCodeSample_BM_Member_Mobile UNIQUE,
    MemberName     NVARCHAR(80)  NOT NULL,
    MemberType     NVARCHAR(20)  NOT NULL CONSTRAINT DF_MobileCodeSample_BM_Member_Type DEFAULT N'Mason',
    City           NVARCHAR(60)  NULL,
    PanNumber      NVARCHAR(10)  NULL,
    PanStatus      NVARCHAR(12)  NOT NULL CONSTRAINT DF_MobileCodeSample_BM_Member_Pan DEFAULT N'NotGiven',
    AadhaarLast4   NCHAR(4)      NULL,        -- never the full number
    AadhaarStatus  NVARCHAR(12)  NOT NULL CONSTRAINT DF_MobileCodeSample_BM_Member_Aadhaar DEFAULT N'NotGiven',
    EngineerName   NVARCHAR(80)  NULL,
    EngineerMobile NVARCHAR(15)  NULL,
    CreatedOn      DATETIME2(0)  NOT NULL CONSTRAINT DF_MobileCodeSample_BM_Member_CreatedOn DEFAULT SYSDATETIME(),
    CONSTRAINT CK_MobileCodeSample_BM_Member_Pan CHECK (PanStatus IN (N'NotGiven', N'Submitted', N'Verified', N'Rejected')),
    CONSTRAINT CK_MobileCodeSample_BM_Member_Aadhaar CHECK (AadhaarStatus IN (N'NotGiven', N'Submitted', N'Verified', N'Rejected'))
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_Product', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_Product (
    ProductID   INT           NOT NULL CONSTRAINT PK_MobileCodeSample_BM_Product PRIMARY KEY,
    CodeLetter  NCHAR(1)      NOT NULL CONSTRAINT UQ_MobileCodeSample_BM_Product_Letter UNIQUE,
    ProductName NVARCHAR(80)  NOT NULL,
    PackText    NVARCHAR(20)  NOT NULL,
    Points      INT           NOT NULL,
    CashValue   DECIMAL(12,2) NOT NULL
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_Coupon', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_Coupon (
    CouponID   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_BM_Coupon PRIMARY KEY,
    CouponCode NVARCHAR(20)  NOT NULL CONSTRAINT UQ_MobileCodeSample_BM_Coupon_Code UNIQUE,
    ProductID  INT           NOT NULL CONSTRAINT FK_MobileCodeSample_BM_Coupon_Product REFERENCES dbo.MobileCodeSample_BM_Product(ProductID),
    Points     INT           NOT NULL,
    CashValue  DECIMAL(12,2) NOT NULL,
    ExpiresOn  DATE          NOT NULL,
    IsBlocked  BIT           NOT NULL CONSTRAINT DF_MobileCodeSample_BM_Coupon_Blocked DEFAULT 0,
    ScannedBy  INT           NULL CONSTRAINT FK_MobileCodeSample_BM_Coupon_Member REFERENCES dbo.MobileCodeSample_BM_Member(MemberID),
    ScannedOn  DATETIME2(0)  NULL,
    DeviceID   NVARCHAR(128) NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_MobileCodeSample_BM_Coupon_Member')
    CREATE INDEX IX_MobileCodeSample_BM_Coupon_Member ON dbo.MobileCodeSample_BM_Coupon (ScannedBy, ScannedOn) INCLUDE (ProductID, Points, CashValue);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_Claim', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_Claim (
    ClaimID     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_BM_Claim PRIMARY KEY,
    MemberID    INT           NOT NULL CONSTRAINT FK_MobileCodeSample_BM_Claim_Member REFERENCES dbo.MobileCodeSample_BM_Member(MemberID),
    Amount      DECIMAL(12,2) NOT NULL,
    Status      NVARCHAR(12)  NOT NULL,      -- Processing / Paid / Rejected
    RequestedOn DATETIME2(0)  NOT NULL,
    SettledOn   DATETIME2(0)  NULL,
    PayoutRef   NVARCHAR(40)  NULL,          -- bank / UPI reference of the payment
    DeviceID    NVARCHAR(128) NULL,
    CONSTRAINT CK_MobileCodeSample_BM_Claim_Status CHECK (Status IN (N'Processing', N'Paid', N'Rejected'))
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_Reward', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_Reward (
    RewardID    INT           NOT NULL CONSTRAINT PK_MobileCodeSample_BM_Reward PRIMARY KEY,
    RewardName  NVARCHAR(80)  NOT NULL,
    Description NVARCHAR(200) NOT NULL,
    PointsCost  INT           NOT NULL,
    Stock       INT           NOT NULL,
    IsActive    BIT           NOT NULL CONSTRAINT DF_MobileCodeSample_BM_Reward_Active DEFAULT 1
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_CartItem', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_CartItem (
    MemberID INT NOT NULL CONSTRAINT FK_MobileCodeSample_BM_CartItem_Member REFERENCES dbo.MobileCodeSample_BM_Member(MemberID),
    RewardID INT NOT NULL CONSTRAINT FK_MobileCodeSample_BM_CartItem_Reward REFERENCES dbo.MobileCodeSample_BM_Reward(RewardID),
    Qty      INT NOT NULL,
    CONSTRAINT PK_MobileCodeSample_BM_CartItem PRIMARY KEY (MemberID, RewardID)
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_RewardOrder', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_RewardOrder (
    OrderID     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_BM_RewardOrder PRIMARY KEY,
    MemberID    INT           NOT NULL CONSTRAINT FK_MobileCodeSample_BM_RewardOrder_Member REFERENCES dbo.MobileCodeSample_BM_Member(MemberID),
    TotalPoints INT           NOT NULL,
    Status      NVARCHAR(12)  NOT NULL,      -- Placed / Dispatched / Delivered / Cancelled
    PlacedOn    DATETIME2(0)  NOT NULL,
    DeviceID    NVARCHAR(128) NULL,
    CONSTRAINT CK_MobileCodeSample_BM_RewardOrder_Status CHECK (Status IN (N'Placed', N'Dispatched', N'Delivered', N'Cancelled'))
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_RewardOrderItem', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_RewardOrderItem (
    OrderID  INT NOT NULL CONSTRAINT FK_MobileCodeSample_BM_RewardOrderItem_Order REFERENCES dbo.MobileCodeSample_BM_RewardOrder(OrderID),
    RewardID INT NOT NULL CONSTRAINT FK_MobileCodeSample_BM_RewardOrderItem_Reward REFERENCES dbo.MobileCodeSample_BM_Reward(RewardID),
    Qty      INT NOT NULL,
    Points   INT NOT NULL,                   -- points of one item when ordered
    CONSTRAINT PK_MobileCodeSample_BM_RewardOrderItem PRIMARY KEY (OrderID, RewardID)
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_BM_Notification', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_BM_Notification (
    NotificationID INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_BM_Notification PRIMARY KEY,
    MemberID       INT            NOT NULL CONSTRAINT FK_MobileCodeSample_BM_Notification_Member REFERENCES dbo.MobileCodeSample_BM_Member(MemberID),
    Title          NVARCHAR(100)  NOT NULL,
    Body           NVARCHAR(300)  NOT NULL,
    IsRead         BIT            NOT NULL CONSTRAINT DF_MobileCodeSample_BM_Notification_Read DEFAULT 0,
    CreatedOn      DATETIME2(0)   NOT NULL CONSTRAINT DF_MobileCodeSample_BM_Notification_CreatedOn DEFAULT SYSDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_MobileCodeSample_BM_Notification_Member')
    CREATE INDEX IX_MobileCodeSample_BM_Notification_Member ON dbo.MobileCodeSample_BM_Notification (MemberID, IsRead, CreatedOn);
GO

/* ------------------------------------------------ Sample data ------------------------------------------------ */
IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_BM_Config)
    INSERT dbo.MobileCodeSample_BM_Config (ConfigKey, ConfigValue, Description) VALUES
    (N'YearlyLimitNoPan', 20000, N'Cash a member can claim in a financial year (Apr-Mar) without a verified PAN'),
    (N'MinClaim', 100, N'Smallest claim'),
    (N'DailyScanLimit', 100, N'Coupons one member can scan in a day');
IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_BM_Product)
    INSERT dbo.MobileCodeSample_BM_Product (ProductID, CodeLetter, ProductName, PackText, Points, CashValue) VALUES
    (1, N'A', N'BuildMate PPC Cement', N'50 kg', 5, 10),
    (2, N'B', N'BuildMate OPC 53 Cement', N'50 kg', 6, 12),
    (3, N'C', N'BuildMate Super Plaster', N'40 kg', 8, 20),
    (4, N'D', N'BuildMate WaterShield', N'20 L', 10, 40);
IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_BM_Reward)
    INSERT dbo.MobileCodeSample_BM_Reward (RewardID, RewardName, Description, PointsCost, Stock) VALUES
    (1, N'Measuring tape 5 m', N'Steel tape with lock and belt clip', 1200, 50),
    (2, N'Spirit level 24 in', N'Aluminium level with 3 vials', 2500, 30),
    (3, N'Safety helmet', N'ISI marked helmet with adjustable strap', 3000, 40),
    (4, N'Two-wheeler service voucher', N'One full service at partner garages', 6000, 25),
    (5, N'Mason tool kit', N'Trowels, float, hammer, line and bag', 8000, 15),
    (6, N'Mixer grinder', N'750 W, 3 jars, 2-year warranty', 15000, 8);
GO
IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_BM_Member)
BEGIN
    DECLARE @Today DATE = CAST(SYSDATETIME() AS DATE);
    DECLARE @FyStart DATE = DATEFROMPARTS(CASE WHEN MONTH(@Today) >= 4 THEN YEAR(@Today) ELSE YEAR(@Today) - 1 END, 4, 1);
    DECLARE @Days INT = CASE WHEN DATEDIFF(DAY, @FyStart, @Today) < 1 THEN 1 ELSE DATEDIFF(DAY, @FyStart, @Today) END;
    INSERT dbo.MobileCodeSample_BM_Member (Mobile, MemberName, MemberType, City, EngineerName, EngineerMobile)
    VALUES (N'9876543210', N'Parthipan', N'Contractor', N'Madurai', N'Karthik', N'9840012345');
    DECLARE @M INT = SCOPE_IDENTITY();

    -- Coupons: already scanned by the demo member this financial year (A 600, B 500, C 1200, D 300 bags),
    -- 50 unscanned coupons per product to try (900001-900050), one expired and one blocked coupon.
    ;WITH n AS (SELECT TOP (1200) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS N FROM sys.all_objects a CROSS JOIN sys.all_objects b),
          scanned AS (SELECT p.ProductID, p.CodeLetter, p.Points, p.CashValue, n.N
                      FROM dbo.MobileCodeSample_BM_Product p
                      JOIN n ON n.N <= CASE p.CodeLetter WHEN N'A' THEN 600 WHEN N'B' THEN 500 WHEN N'C' THEN 1200 ELSE 300 END)
    INSERT dbo.MobileCodeSample_BM_Coupon (CouponCode, ProductID, Points, CashValue, ExpiresOn, ScannedBy, ScannedOn)
    SELECT N'BM' + CodeLetter + RIGHT(N'000000' + CAST(N AS NVARCHAR(6)), 6), ProductID, Points, CashValue, DATEADD(YEAR, 1, @Today), @M,
           DATEADD(MINUTE, 600 + (N * 7) % 480, CAST(DATEADD(DAY, -(N % @Days), @Today) AS DATETIME2(0)))
    FROM scanned;
    ;WITH n AS (SELECT TOP (50) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS N FROM sys.all_objects)
    INSERT dbo.MobileCodeSample_BM_Coupon (CouponCode, ProductID, Points, CashValue, ExpiresOn)
    SELECT N'BM' + p.CodeLetter + CAST(900000 + n.N AS NVARCHAR(6)), p.ProductID, p.Points, p.CashValue, DATEADD(YEAR, 1, @Today)
    FROM dbo.MobileCodeSample_BM_Product p CROSS JOIN n;
    INSERT dbo.MobileCodeSample_BM_Coupon (CouponCode, ProductID, Points, CashValue, ExpiresOn, IsBlocked) VALUES
    (N'BMA990001', 1, 5, 10, DATEADD(DAY, -1, @Today), 0),   -- expired
    (N'BMB990001', 2, 6, 12, DATEADD(YEAR, 1, @Today), 1);   -- blocked (reported stolen)

    -- Two claims paid this year: Rs 19,990 of the Rs 20,000 limit without PAN.
    INSERT dbo.MobileCodeSample_BM_Claim (MemberID, Amount, Status, RequestedOn, SettledOn, PayoutRef) VALUES
    (@M, 12000, N'Paid', DATEADD(HOUR, 11, CAST(DATEADD(DAY, (@Days * 1) / 3, @FyStart) AS DATETIME2(0))), DATEADD(HOUR, 35, CAST(DATEADD(DAY, (@Days * 1) / 3, @FyStart) AS DATETIME2(0))), N'UTR4410023871'),
    (@M, 7990, N'Paid', DATEADD(HOUR, 11, CAST(DATEADD(DAY, (@Days * 2) / 3, @FyStart) AS DATETIME2(0))), DATEADD(HOUR, 35, CAST(DATEADD(DAY, (@Days * 2) / 3, @FyStart) AS DATETIME2(0))), N'UTR4410098112');

    -- One delivered reward order (Safety helmet, 3,000 points).
    INSERT dbo.MobileCodeSample_BM_RewardOrder (MemberID, TotalPoints, Status, PlacedOn)
    VALUES (@M, 3000, N'Delivered', DATEADD(HOUR, 15, CAST(DATEADD(DAY, @Days / 2, @FyStart) AS DATETIME2(0))));
    INSERT dbo.MobileCodeSample_BM_RewardOrderItem (OrderID, RewardID, Qty, Points) VALUES (SCOPE_IDENTITY(), 3, 1, 3000);

    INSERT dbo.MobileCodeSample_BM_Notification (MemberID, Title, Body, IsRead, CreatedOn) VALUES
    (@M, N'Welcome to BuildMate Rewards', N'Scan the coupon in every bag to earn points and cash.', 1, CAST(@FyStart AS DATETIME2(0))),
    (@M, N'Payment completed', N'₹7,990 was paid to your bank account (UTR4410098112).', 0, DATEADD(HOUR, 35, CAST(DATEADD(DAY, (@Days * 2) / 3, @FyStart) AS DATETIME2(0)))),
    (@M, N'Update your PAN', N'You have reached the yearly limit of ₹20,000. Update your PAN to claim more.', 0, DATEADD(HOUR, 36, CAST(DATEADD(DAY, (@Days * 2) / 3, @FyStart) AS DATETIME2(0))));
END;
GO

/* ------------------------------------------------ Internal: member balances ------------------------------------------------ */
-- One row of numbers for a member: this year's points, points available, cash ready / processing / paid this year.
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Balance_Get_sp
    @MemberID INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(SYSDATETIME() AS DATE);
    DECLARE @FyStart DATE = DATEFROMPARTS(CASE WHEN MONTH(@Today) >= 4 THEN YEAR(@Today) ELSE YEAR(@Today) - 1 END, 4, 1);
    DECLARE @Earned INT, @YearPoints INT, @Cash DECIMAL(12,2);
    SELECT @Earned = ISNULL(SUM(Points), 0), @Cash = ISNULL(SUM(CashValue), 0),
           @YearPoints = ISNULL(SUM(CASE WHEN ScannedOn >= @FyStart THEN Points END), 0)
    FROM dbo.MobileCodeSample_BM_Coupon WHERE ScannedBy = @MemberID;
    DECLARE @Spent INT = (SELECT ISNULL(SUM(TotalPoints), 0) FROM dbo.MobileCodeSample_BM_RewardOrder WHERE MemberID = @MemberID AND Status <> N'Cancelled');
    DECLARE @Claimed DECIMAL(12,2), @Processing DECIMAL(12,2), @PaidYear DECIMAL(12,2), @ProcessingYear DECIMAL(12,2);
    SELECT @Claimed = ISNULL(SUM(CASE WHEN Status <> N'Rejected' THEN Amount END), 0),
           @Processing = ISNULL(SUM(CASE WHEN Status = N'Processing' THEN Amount END), 0),
           @PaidYear = ISNULL(SUM(CASE WHEN Status = N'Paid' AND RequestedOn >= @FyStart THEN Amount END), 0),
           @ProcessingYear = ISNULL(SUM(CASE WHEN Status = N'Processing' AND RequestedOn >= @FyStart THEN Amount END), 0)
    FROM dbo.MobileCodeSample_BM_Claim WHERE MemberID = @MemberID;
    SELECT @YearPoints AS YearPoints, @Earned - @Spent AS PointsAvailable, @Cash - @Claimed AS CashReady,
           @Processing AS CashProcessing, @PaidYear AS PaidThisYear, @PaidYear + @ProcessingYear AS ClaimedThisYear, @FyStart AS FyStart;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Notify_sp
    @MemberID INT, @Title NVARCHAR(100), @Body NVARCHAR(300)
AS
BEGIN
    SET NOCOUNT ON;
    INSERT dbo.MobileCodeSample_BM_Notification (MemberID, Title, Body) VALUES (@MemberID, @Title, @Body);
END;
GO

/* ------------------------------------------------ App procedures ------------------------------------------------ */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Member_SignIn_sp
    @Mobile NVARCHAR(15), @MemberName NVARCHAR(80) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @Mobile = LTRIM(RTRIM(ISNULL(@Mobile, N'')));
    SET @MemberName = NULLIF(LTRIM(RTRIM(@MemberName)), N'');
    IF LEN(@Mobile) <> 10 OR @Mobile NOT LIKE N'[6-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'
    BEGIN
        SELECT 1 AS MsgCode, N'Enter a valid 10-digit mobile number.' AS MsgDesc, CAST(NULL AS NVARCHAR(15)) AS UserID, CAST(NULL AS NVARCHAR(80)) AS MemberName;
        RETURN;
    END;
    IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @Mobile)
    BEGIN
        IF @MemberName IS NULL
        BEGIN
            SELECT 1 AS MsgCode, N'New member: enter your name to register.' AS MsgDesc, CAST(NULL AS NVARCHAR(15)) AS UserID, CAST(NULL AS NVARCHAR(80)) AS MemberName;
            RETURN;
        END;
        INSERT dbo.MobileCodeSample_BM_Member (Mobile, MemberName, EngineerName, EngineerMobile) VALUES (@Mobile, @MemberName, N'Karthik', N'9840012345');
        DECLARE @New INT = SCOPE_IDENTITY();
        EXEC dbo.MobileCodeSample_BM_Notify_sp @New, N'Welcome to BuildMate Rewards', N'Scan the coupon in every bag to earn points and cash.';
    END;
    -- UserID: the Studio opens the app session for it (Project > Execution Mode > App sign-in, user ID column "UserID").
    SELECT 0 AS MsgCode, N'Welcome, ' + MemberName + N'!' AS MsgDesc, Mobile AS UserID, MemberName
    FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @Mobile;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Home_Get_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT, @Name NVARCHAR(80), @Engineer NVARCHAR(80), @EngineerMobile NVARCHAR(15);
    SELECT @MemberID = MemberID, @Name = MemberName, @Engineer = EngineerName, @EngineerMobile = EngineerMobile
    FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID;
    DECLARE @b TABLE (YearPoints INT, PointsAvailable INT, CashReady DECIMAL(12,2), CashProcessing DECIMAL(12,2), PaidThisYear DECIMAL(12,2), ClaimedThisYear DECIMAL(12,2), FyStart DATE);
    INSERT @b EXEC dbo.MobileCodeSample_BM_Balance_Get_sp @MemberID;
    DECLARE @Unread INT = (SELECT COUNT(*) FROM dbo.MobileCodeSample_BM_Notification WHERE MemberID = @MemberID AND IsRead = 0);
    SELECT ISNULL(@Name, N'') AS MemberName,
           N'Financial Period Apr ' + CAST(YEAR(FyStart) AS NVARCHAR(4)) + N' - Mar ' + CAST(YEAR(FyStart) + 1 AS NVARCHAR(4)) AS FinYearText,
           FORMAT(YearPoints, N'N0', N'en-IN') AS PointsText,
           N'Available to redeem: ' + FORMAT(PointsAvailable, N'N0', N'en-IN') + N' points' AS AvailableText,
           N'₹ ' + FORMAT(CashReady, N'N0', N'en-IN') AS ReadyText,
           CAST(@Unread AS NVARCHAR(10)) AS UnreadText,
           CAST(CASE WHEN @Unread > 0 THEN 1 ELSE 0 END AS BIT) AS ShowUnread,
           ISNULL(@Engineer, N'') + N' · Technical Engineer' AS EngineerText,
           ISNULL(@EngineerMobile, N'') AS EngineerMobile
    FROM @b;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Coupon_Scan_sp
    @CouponCode NVARCHAR(40), @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    -- The QR code may carry a link (https://.../c/BMA900001) or just the code; spaces and case do not matter.
    SET @CouponCode = UPPER(REPLACE(LTRIM(RTRIM(ISNULL(@CouponCode, N''))), N' ', N''));
    IF CHARINDEX(N'/', @CouponCode) > 0 SET @CouponCode = RIGHT(@CouponCode, CHARINDEX(N'/', REVERSE(@CouponCode)) - 1);
    DECLARE @Fail NVARCHAR(300), @CouponID INT, @Expires DATE, @Blocked BIT, @ScannedBy INT, @ScannedOn DATETIME2(0);
    SELECT @CouponID = CouponID, @Expires = ExpiresOn, @Blocked = IsBlocked, @ScannedBy = ScannedBy, @ScannedOn = ScannedOn
    FROM dbo.MobileCodeSample_BM_Coupon WHERE CouponCode = @CouponCode;
    DECLARE @Limit INT = (SELECT CAST(ConfigValue AS INT) FROM dbo.MobileCodeSample_BM_Config WHERE ConfigKey = N'DailyScanLimit');

    IF @MemberID IS NULL SET @Fail = N'Sign in again to scan coupons.';
    ELSE IF @CouponCode = N'' SET @Fail = N'Scan the QR code or type the coupon code.';
    ELSE IF @CouponID IS NULL SET @Fail = N'Coupon ' + @CouponCode + N' was not found. Check the code and try again.';
    ELSE IF @ScannedBy = @MemberID SET @Fail = N'You already scanned this coupon on ' + FORMAT(@ScannedOn, N'dd MMM yyyy') + N'.';
    ELSE IF @ScannedBy IS NOT NULL SET @Fail = N'This coupon was already used by another member.';
    ELSE IF @Blocked = 1 SET @Fail = N'This coupon cannot be used. Contact your engineer.';
    ELSE IF @Expires < CAST(SYSDATETIME() AS DATE) SET @Fail = N'This coupon expired on ' + FORMAT(@Expires, N'dd MMM yyyy') + N'.';
    ELSE IF (SELECT COUNT(*) FROM dbo.MobileCodeSample_BM_Coupon WHERE ScannedBy = @MemberID AND ScannedOn >= CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0))) >= @Limit
        SET @Fail = N'You can scan up to ' + CAST(@Limit AS NVARCHAR(10)) + N' coupons a day. Try again tomorrow.';
    IF @Fail IS NOT NULL
    BEGIN
        SELECT 1 AS MsgCode, @Fail AS MsgDesc, CAST(NULL AS NVARCHAR(80)) AS ProductName, CAST(NULL AS NVARCHAR(40)) AS PointsText, CAST(NULL AS NVARCHAR(40)) AS CashText;
        RETURN;
    END;

    -- Credited once: only an unscanned coupon is updated, even when two phones scan it at the same moment.
    UPDATE dbo.MobileCodeSample_BM_Coupon SET ScannedBy = @MemberID, ScannedOn = SYSDATETIME(), DeviceID = @DeviceID
    WHERE CouponID = @CouponID AND ScannedBy IS NULL;
    IF @@ROWCOUNT = 0
    BEGIN
        SELECT 1 AS MsgCode, N'This coupon was already used by another member.' AS MsgDesc, CAST(NULL AS NVARCHAR(80)) AS ProductName, CAST(NULL AS NVARCHAR(40)) AS PointsText, CAST(NULL AS NVARCHAR(40)) AS CashText;
        RETURN;
    END;
    DECLARE @Product NVARCHAR(80), @Points INT, @Cash DECIMAL(12,2);
    SELECT @Product = p.ProductName + N' ' + p.PackText, @Points = c.Points, @Cash = c.CashValue
    FROM dbo.MobileCodeSample_BM_Coupon c JOIN dbo.MobileCodeSample_BM_Product p ON p.ProductID = c.ProductID WHERE c.CouponID = @CouponID;
    DECLARE @Body NVARCHAR(300) = @Product + N': +' + CAST(@Points AS NVARCHAR(10)) + N' points, ₹' + FORMAT(@Cash, N'N0', N'en-IN') + N' ready to claim.';
    EXEC dbo.MobileCodeSample_BM_Notify_sp @MemberID, N'Coupon credited', @Body;
    SELECT 0 AS MsgCode, N'Coupon credited: +' + CAST(@Points AS NVARCHAR(10)) + N' points and ₹' + FORMAT(@Cash, N'N0', N'en-IN') + N'.' AS MsgDesc,
           @Product AS ProductName, N'+' + CAST(@Points AS NVARCHAR(10)) + N' points' AS PointsText, N'+ ₹' + FORMAT(@Cash, N'N0', N'en-IN') AS CashText;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Wallet_Get_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT, @Pan NVARCHAR(12), @Aadhaar NVARCHAR(12);
    SELECT @MemberID = MemberID, @Pan = PanStatus, @Aadhaar = AadhaarStatus FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID;
    DECLARE @b TABLE (YearPoints INT, PointsAvailable INT, CashReady DECIMAL(12,2), CashProcessing DECIMAL(12,2), PaidThisYear DECIMAL(12,2), ClaimedThisYear DECIMAL(12,2), FyStart DATE);
    INSERT @b EXEC dbo.MobileCodeSample_BM_Balance_Get_sp @MemberID;
    DECLARE @Limit DECIMAL(12,2) = (SELECT ConfigValue FROM dbo.MobileCodeSample_BM_Config WHERE ConfigKey = N'YearlyLimitNoPan');
    DECLARE @Min DECIMAL(12,2) = (SELECT ConfigValue FROM dbo.MobileCodeSample_BM_Config WHERE ConfigKey = N'MinClaim');
    SELECT N'₹ ' + FORMAT(PaidThisYear, N'N0', N'en-IN') AS PaidText,
           N'₹ ' + FORMAT(CashReady, N'N0', N'en-IN') AS ReadyText,
           N'₹ ' + FORMAT(CashProcessing, N'N0', N'en-IN') AS ProcessingText,
           CAST(CASE WHEN CashReady >= @Min THEN 1 ELSE 0 END AS BIT) AS CanClaim,
           -- Yearly limit reached without a verified PAN: the note asks for the PAN.
           CAST(CASE WHEN @Pan <> N'Verified' AND ClaimedThisYear + @Min > @Limit THEN 1 ELSE 0 END AS BIT) AS ShowPanNote,
           CASE WHEN @Pan = N'Submitted' THEN N'Note: You have reached the yearly limit of ₹' + FORMAT(@Limit, N'N0', N'en-IN') + N'. Your PAN is being verified; claims open once it is verified.'
                ELSE N'Note: You have reached the yearly limit of ₹' + FORMAT(@Limit, N'N0', N'en-IN') + N'. Update your PAN details to proceed with the redemption.' END AS PanNoteText,
           CAST(CASE WHEN @Aadhaar IN (N'NotGiven', N'Rejected') THEN 1 ELSE 0 END AS BIT) AS ShowAadhaarLink,
           CASE WHEN @Pan = N'Verified' THEN N'PAN verified: no yearly limit.'
                ELSE N'Claimed this year ₹' + FORMAT(ClaimedThisYear, N'N0', N'en-IN') + N' of ₹' + FORMAT(@Limit, N'N0', N'en-IN') + N' (limit without PAN)' END AS LimitText
    FROM @b;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Claim_Request_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @MemberID INT, @Pan NVARCHAR(12), @Aadhaar NVARCHAR(12);
    SELECT @MemberID = MemberID, @Pan = PanStatus, @Aadhaar = AadhaarStatus FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID;
    DECLARE @Limit DECIMAL(12,2) = (SELECT ConfigValue FROM dbo.MobileCodeSample_BM_Config WHERE ConfigKey = N'YearlyLimitNoPan');
    DECLARE @Min DECIMAL(12,2) = (SELECT ConfigValue FROM dbo.MobileCodeSample_BM_Config WHERE ConfigKey = N'MinClaim');
    IF @MemberID IS NULL
    BEGIN
        SELECT 1 AS MsgCode, N'Sign in again to claim.' AS MsgDesc;
        RETURN;
    END;
    BEGIN TRANSACTION;
    -- One claim at a time per member: lock the member row while the balance is worked out.
    UPDATE dbo.MobileCodeSample_BM_Member SET MemberName = MemberName WHERE MemberID = @MemberID;
    DECLARE @b TABLE (YearPoints INT, PointsAvailable INT, CashReady DECIMAL(12,2), CashProcessing DECIMAL(12,2), PaidThisYear DECIMAL(12,2), ClaimedThisYear DECIMAL(12,2), FyStart DATE);
    INSERT @b EXEC dbo.MobileCodeSample_BM_Balance_Get_sp @MemberID;
    DECLARE @Ready DECIMAL(12,2), @Claimed DECIMAL(12,2);
    SELECT @Ready = CashReady, @Claimed = ClaimedThisYear FROM @b;
    DECLARE @Amount DECIMAL(12,2) = @Ready, @Fail NVARCHAR(300);
    IF @Pan <> N'Verified' AND @Amount > @Limit - @Claimed SET @Amount = @Limit - @Claimed;   -- without PAN: what is left of the yearly limit
    IF @Ready < @Min SET @Fail = N'You need at least ₹' + FORMAT(@Min, N'N0', N'en-IN') + N' ready to claim.';
    ELSE IF @Aadhaar IN (N'NotGiven', N'Rejected') SET @Fail = N'Update your Aadhaar details to claim.';
    ELSE IF @Amount < @Min AND @Pan = N'Submitted' SET @Fail = N'You have reached the yearly limit of ₹' + FORMAT(@Limit, N'N0', N'en-IN') + N'. Your PAN is being verified; claim again once it is verified.';
    ELSE IF @Amount < @Min SET @Fail = N'You have reached the yearly limit of ₹' + FORMAT(@Limit, N'N0', N'en-IN') + N'. Update your PAN details to claim more.';
    IF @Fail IS NOT NULL
    BEGIN
        ROLLBACK TRANSACTION;
        SELECT 1 AS MsgCode, @Fail AS MsgDesc;
        RETURN;
    END;
    INSERT dbo.MobileCodeSample_BM_Claim (MemberID, Amount, Status, RequestedOn, DeviceID) VALUES (@MemberID, @Amount, N'Processing', SYSDATETIME(), @DeviceID);
    DECLARE @Body NVARCHAR(300) = N'Your claim of ₹' + FORMAT(@Amount, N'N0', N'en-IN') + N' is being processed. It is paid to your bank account in 2-3 working days.';
    EXEC dbo.MobileCodeSample_BM_Notify_sp @MemberID, N'Claim received', @Body;
    COMMIT TRANSACTION;
    SELECT 0 AS MsgCode,
           N'₹' + FORMAT(@Amount, N'N0', N'en-IN') + N' sent for payment.' +
           CASE WHEN @Amount < @Ready THEN N' The rest (₹' + FORMAT(@Ready - @Amount, N'N0', N'en-IN') + N') needs a verified PAN.' ELSE N'' END AS MsgDesc;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Wallet_History_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    -- Scans by day (credits) and claims, newest first.
    SELECT TOP (100) EntryKey, Title, SubTitle, AmountText, StatusText
    FROM (
        SELECT N'S' + CONVERT(NVARCHAR(8), CAST(ScannedOn AS DATE), 112) AS EntryKey,
               CAST(COUNT(*) AS NVARCHAR(10)) + CASE WHEN COUNT(*) = 1 THEN N' coupon scanned' ELSE N' coupons scanned' END AS Title,
               FORMAT(CAST(ScannedOn AS DATE), N'dd MMM yyyy') + N' · +' + FORMAT(SUM(Points), N'N0', N'en-IN') + N' points' AS SubTitle,
               N'+ ₹' + FORMAT(SUM(CashValue), N'N0', N'en-IN') AS AmountText, N'Credited' AS StatusText,
               MAX(ScannedOn) AS SortOn
        FROM dbo.MobileCodeSample_BM_Coupon WHERE ScannedBy = @MemberID GROUP BY CAST(ScannedOn AS DATE)
        UNION ALL
        SELECT N'C' + CAST(ClaimID AS NVARCHAR(10)), N'Claim to bank account',
               FORMAT(RequestedOn, N'dd MMM yyyy') + ISNULL(N' · ' + PayoutRef, N''),
               N'- ₹' + FORMAT(Amount, N'N0', N'en-IN'), Status, RequestedOn
        FROM dbo.MobileCodeSample_BM_Claim WHERE MemberID = @MemberID
    ) h
    ORDER BY SortOn DESC;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Purchase_Summary_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    SELECT p.ProductID, p.ProductName + N' ' + p.PackText AS ProductName,
           FORMAT(COUNT(c.CouponID), N'N0', N'en-IN') + CASE WHEN COUNT(c.CouponID) = 1 THEN N' bag' ELSE N' bags' END AS BagsText,
           FORMAT(SUM(c.Points), N'N0', N'en-IN') + N' points · ₹' + FORMAT(SUM(c.CashValue), N'N0', N'en-IN') AS EarnedText,
           N'Last scanned ' + FORMAT(MAX(c.ScannedOn), N'dd MMM yyyy') AS LastText
    FROM dbo.MobileCodeSample_BM_Product p
    JOIN dbo.MobileCodeSample_BM_Coupon c ON c.ProductID = p.ProductID AND c.ScannedBy = @MemberID
    GROUP BY p.ProductID, p.ProductName, p.PackText
    ORDER BY COUNT(c.CouponID) DESC, p.ProductID;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Reward_List_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT RewardID, RewardName, Description, FORMAT(PointsCost, N'N0', N'en-IN') + N' points' AS PointsText,
           CASE WHEN Stock = 0 THEN N'Out of stock' WHEN Stock <= 10 THEN N'Only ' + CAST(Stock AS NVARCHAR(10)) + N' left' ELSE N'In stock' END AS StockText
    FROM dbo.MobileCodeSample_BM_Reward WHERE IsActive = 1 ORDER BY PointsCost, RewardID;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Cart_Add_sp
    @RewardID INT, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    DECLARE @Name NVARCHAR(80), @Stock INT, @Qty INT;
    SELECT @Name = RewardName, @Stock = Stock FROM dbo.MobileCodeSample_BM_Reward WHERE RewardID = @RewardID AND IsActive = 1;
    SET @Qty = ISNULL((SELECT Qty FROM dbo.MobileCodeSample_BM_CartItem WHERE MemberID = @MemberID AND RewardID = @RewardID), 0);
    DECLARE @Fail NVARCHAR(300);
    IF @MemberID IS NULL SET @Fail = N'Sign in again.';
    ELSE IF @Name IS NULL SET @Fail = N'This reward is no longer available.';
    ELSE IF @Stock <= @Qty SET @Fail = CASE WHEN @Stock = 0 THEN @Name + N' is out of stock.' ELSE N'Only ' + CAST(@Stock AS NVARCHAR(10)) + N' ' + @Name + N' left.' END;
    ELSE IF @Qty >= 5 SET @Fail = N'You can order up to 5 of one reward.';
    IF @Fail IS NOT NULL
    BEGIN
        SELECT 1 AS MsgCode, @Fail AS MsgDesc;
        RETURN;
    END;
    IF @Qty = 0 INSERT dbo.MobileCodeSample_BM_CartItem (MemberID, RewardID, Qty) VALUES (@MemberID, @RewardID, 1);
    ELSE UPDATE dbo.MobileCodeSample_BM_CartItem SET Qty = Qty + 1 WHERE MemberID = @MemberID AND RewardID = @RewardID;
    SELECT 0 AS MsgCode, @Name + N' added to the cart.' AS MsgDesc;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Cart_Remove_sp
    @RewardID INT, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    DELETE dbo.MobileCodeSample_BM_CartItem WHERE MemberID = @MemberID AND RewardID = @RewardID;
    IF @@ROWCOUNT = 0 SELECT 1 AS MsgCode, N'This reward is not in your cart.' AS MsgDesc;
    ELSE SELECT 0 AS MsgCode, N'Removed from the cart.' AS MsgDesc;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Cart_List_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    SELECT ci.RewardID, r.RewardName, N'Qty ' + CAST(ci.Qty AS NVARCHAR(10)) + N' × ' + FORMAT(r.PointsCost, N'N0', N'en-IN') AS QtyText,
           FORMAT(ci.Qty * r.PointsCost, N'N0', N'en-IN') + N' pts' AS PointsText
    FROM dbo.MobileCodeSample_BM_CartItem ci JOIN dbo.MobileCodeSample_BM_Reward r ON r.RewardID = ci.RewardID
    WHERE ci.MemberID = @MemberID ORDER BY r.PointsCost, r.RewardID;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Cart_Summary_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    DECLARE @b TABLE (YearPoints INT, PointsAvailable INT, CashReady DECIMAL(12,2), CashProcessing DECIMAL(12,2), PaidThisYear DECIMAL(12,2), ClaimedThisYear DECIMAL(12,2), FyStart DATE);
    INSERT @b EXEC dbo.MobileCodeSample_BM_Balance_Get_sp @MemberID;
    DECLARE @Total INT, @Items INT;
    SELECT @Total = ISNULL(SUM(ci.Qty * r.PointsCost), 0), @Items = ISNULL(SUM(ci.Qty), 0)
    FROM dbo.MobileCodeSample_BM_CartItem ci JOIN dbo.MobileCodeSample_BM_Reward r ON r.RewardID = ci.RewardID WHERE ci.MemberID = @MemberID;
    SELECT FORMAT(@Total, N'N0', N'en-IN') + N' points' AS TotalText,
           N'You have ' + FORMAT(PointsAvailable, N'N0', N'en-IN') + N' points' AS AvailableText,
           CAST(CASE WHEN @Items > 0 AND @Total <= PointsAvailable THEN 1 ELSE 0 END AS BIT) AS CanOrder,
           CAST(CASE WHEN @Items > 0 THEN 1 ELSE 0 END AS BIT) AS HasItems,
           CASE WHEN @Items = 0 THEN N'Your cart is empty. Add rewards from the catalogue.'
                WHEN @Total > PointsAvailable THEN N'You need ' + FORMAT(@Total - PointsAvailable, N'N0', N'en-IN') + N' more points. Remove an item or scan more coupons.'
                ELSE N'' END AS NoteText
    FROM @b;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Order_Place_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    IF @MemberID IS NULL
    BEGIN
        SELECT 1 AS MsgCode, N'Sign in again.' AS MsgDesc, CAST(NULL AS NVARCHAR(20)) AS OrderCode;
        RETURN;
    END;
    BEGIN TRANSACTION;
    UPDATE dbo.MobileCodeSample_BM_Member SET MemberName = MemberName WHERE MemberID = @MemberID;   -- one order at a time
    DECLARE @b TABLE (YearPoints INT, PointsAvailable INT, CashReady DECIMAL(12,2), CashProcessing DECIMAL(12,2), PaidThisYear DECIMAL(12,2), ClaimedThisYear DECIMAL(12,2), FyStart DATE);
    INSERT @b EXEC dbo.MobileCodeSample_BM_Balance_Get_sp @MemberID;
    DECLARE @Available INT = (SELECT PointsAvailable FROM @b);
    DECLARE @Total INT = (SELECT ISNULL(SUM(ci.Qty * r.PointsCost), 0) FROM dbo.MobileCodeSample_BM_CartItem ci JOIN dbo.MobileCodeSample_BM_Reward r ON r.RewardID = ci.RewardID WHERE ci.MemberID = @MemberID);
    DECLARE @Short NVARCHAR(80) = (SELECT TOP (1) r.RewardName FROM dbo.MobileCodeSample_BM_CartItem ci JOIN dbo.MobileCodeSample_BM_Reward r WITH (UPDLOCK) ON r.RewardID = ci.RewardID
                                   WHERE ci.MemberID = @MemberID AND (r.Stock < ci.Qty OR r.IsActive = 0));
    DECLARE @Fail NVARCHAR(300);
    IF @Total = 0 SET @Fail = N'Your cart is empty.';
    ELSE IF @Short IS NOT NULL SET @Fail = N'Not enough ' + @Short + N' in stock. Remove it or lower the quantity.';
    ELSE IF @Total > @Available SET @Fail = N'You need ' + FORMAT(@Total - @Available, N'N0', N'en-IN') + N' more points for this order.';
    IF @Fail IS NOT NULL
    BEGIN
        ROLLBACK TRANSACTION;
        SELECT 1 AS MsgCode, @Fail AS MsgDesc, CAST(NULL AS NVARCHAR(20)) AS OrderCode;
        RETURN;
    END;
    DECLARE @ids TABLE (OrderID INT);
    INSERT dbo.MobileCodeSample_BM_RewardOrder (MemberID, TotalPoints, Status, PlacedOn, DeviceID) OUTPUT inserted.OrderID INTO @ids
    VALUES (@MemberID, @Total, N'Placed', SYSDATETIME(), @DeviceID);
    DECLARE @OrderID INT = (SELECT OrderID FROM @ids);
    INSERT dbo.MobileCodeSample_BM_RewardOrderItem (OrderID, RewardID, Qty, Points)
    SELECT @OrderID, ci.RewardID, ci.Qty, r.PointsCost FROM dbo.MobileCodeSample_BM_CartItem ci JOIN dbo.MobileCodeSample_BM_Reward r ON r.RewardID = ci.RewardID WHERE ci.MemberID = @MemberID;
    UPDATE r SET Stock = r.Stock - ci.Qty FROM dbo.MobileCodeSample_BM_Reward r JOIN dbo.MobileCodeSample_BM_CartItem ci ON ci.RewardID = r.RewardID WHERE ci.MemberID = @MemberID;
    DELETE dbo.MobileCodeSample_BM_CartItem WHERE MemberID = @MemberID;
    DECLARE @Code NVARCHAR(20) = N'RD' + RIGHT(N'000000' + CAST(@OrderID AS NVARCHAR(10)), 6);
    DECLARE @Body NVARCHAR(300) = N'Order ' + @Code + N' for ' + FORMAT(@Total, N'N0', N'en-IN') + N' points is placed. Your engineer will deliver it.';
    EXEC dbo.MobileCodeSample_BM_Notify_sp @MemberID, N'Reward order placed', @Body;
    COMMIT TRANSACTION;
    SELECT 0 AS MsgCode, N'Order ' + @Code + N' placed.' AS MsgDesc, @Code AS OrderCode;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Order_List_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    SELECT o.OrderID, N'RD' + RIGHT(N'000000' + CAST(o.OrderID AS NVARCHAR(10)), 6) AS OrderCode,
           (SELECT STRING_AGG(CAST(oi.Qty AS NVARCHAR(10)) + N' × ' + r.RewardName, N', ')
            FROM dbo.MobileCodeSample_BM_RewardOrderItem oi JOIN dbo.MobileCodeSample_BM_Reward r ON r.RewardID = oi.RewardID WHERE oi.OrderID = o.OrderID) AS ItemsText,
           FORMAT(o.PlacedOn, N'dd MMM yyyy') + N' · ' + FORMAT(o.TotalPoints, N'N0', N'en-IN') + N' points' AS InfoText,
           o.Status AS StatusText
    FROM dbo.MobileCodeSample_BM_RewardOrder o WHERE o.MemberID = @MemberID ORDER BY o.PlacedOn DESC, o.OrderID DESC;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Notification_List_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    SELECT TOP (50) NotificationID, Title, Body, FORMAT(CreatedOn, N'dd MMM yyyy, hh:mm tt') AS TimeText,
           CASE WHEN IsRead = 0 THEN N'New' ELSE N'' END AS StatusText
    FROM dbo.MobileCodeSample_BM_Notification WHERE MemberID = @MemberID ORDER BY CreatedOn DESC, NotificationID DESC;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Notification_ReadAll_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT = (SELECT MemberID FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID);
    UPDATE dbo.MobileCodeSample_BM_Notification SET IsRead = 1 WHERE MemberID = @MemberID AND IsRead = 0;
    DECLARE @Count INT = @@ROWCOUNT;
    SELECT 0 AS MsgCode, CASE WHEN @Count = 0 THEN N'No new notifications.' ELSE N'All notifications marked as read.' END AS MsgDesc;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Profile_Get_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT MemberName, N'+91 ' + Mobile AS MobileText, MemberType + ISNULL(N' · ' + City, N'') AS MemberTypeText,
           CASE WHEN PanNumber IS NULL THEN N'Not given' ELSE LEFT(PanNumber, 2) + N'XXXXX' + RIGHT(PanNumber, 3) END AS PanText,
           CASE PanStatus WHEN N'NotGiven' THEN N'Not given' WHEN N'Submitted' THEN N'Being verified' ELSE PanStatus END AS PanStatusText,
           CASE WHEN AadhaarLast4 IS NULL THEN N'Not given' ELSE N'XXXX XXXX ' + AadhaarLast4 END AS AadhaarText,
           CASE AadhaarStatus WHEN N'NotGiven' THEN N'Not given' WHEN N'Submitted' THEN N'Being verified' ELSE AadhaarStatus END AS AadhaarStatusText,
           CAST(CASE WHEN PanStatus IN (N'NotGiven', N'Rejected') THEN 1 ELSE 0 END AS BIT) AS ShowPanForm,
           CAST(CASE WHEN AadhaarStatus IN (N'NotGiven', N'Rejected') THEN 1 ELSE 0 END AS BIT) AS ShowAadhaarForm,
           ISNULL(EngineerName, N'') + N' · +91 ' + ISNULL(EngineerMobile, N'') AS EngineerText
    FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Pan_Update_sp
    @PanNumber NVARCHAR(20), @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT, @Status NVARCHAR(12);
    SELECT @MemberID = MemberID, @Status = PanStatus FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID;
    SET @PanNumber = UPPER(REPLACE(LTRIM(RTRIM(ISNULL(@PanNumber, N''))), N' ', N''));
    DECLARE @Fail NVARCHAR(300);
    IF @MemberID IS NULL SET @Fail = N'Sign in again.';
    ELSE IF @Status = N'Verified' SET @Fail = N'Your PAN is already verified.';
    ELSE IF @Status = N'Submitted' SET @Fail = N'Your PAN is being verified.';
    ELSE IF LEN(@PanNumber) <> 10 OR @PanNumber NOT LIKE N'[A-Z][A-Z][A-Z][A-Z][A-Z][0-9][0-9][0-9][0-9][A-Z]' COLLATE Latin1_General_BIN
        SET @Fail = N'Enter a valid PAN, e.g. ABCDE1234F.';
    IF @Fail IS NOT NULL
    BEGIN
        SELECT 1 AS MsgCode, @Fail AS MsgDesc;
        RETURN;
    END;
    -- Verified by the back office (Kyc_Verify_sp) or by a KYC service called from the API server.
    UPDATE dbo.MobileCodeSample_BM_Member SET PanNumber = @PanNumber, PanStatus = N'Submitted' WHERE MemberID = @MemberID;
    EXEC dbo.MobileCodeSample_BM_Notify_sp @MemberID, N'PAN received', N'We are verifying your PAN. Claims above the yearly limit open once it is verified.';
    SELECT 0 AS MsgCode, N'PAN submitted for verification.' AS MsgDesc;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Aadhaar_Update_sp
    @AadhaarNumber NVARCHAR(20), @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT, @Status NVARCHAR(12);
    SELECT @MemberID = MemberID, @Status = AadhaarStatus FROM dbo.MobileCodeSample_BM_Member WHERE Mobile = @UserID;
    SET @AadhaarNumber = REPLACE(REPLACE(LTRIM(RTRIM(ISNULL(@AadhaarNumber, N''))), N' ', N''), N'-', N'');
    DECLARE @Fail NVARCHAR(300);
    IF @MemberID IS NULL SET @Fail = N'Sign in again.';
    ELSE IF @Status IN (N'Submitted', N'Verified') SET @Fail = N'Your Aadhaar is already given.';
    ELSE IF LEN(@AadhaarNumber) <> 12 OR @AadhaarNumber NOT LIKE N'[2-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'
        SET @Fail = N'Enter your 12-digit Aadhaar number.';
    IF @Fail IS NOT NULL
    BEGIN
        SELECT 1 AS MsgCode, @Fail AS MsgDesc;
        RETURN;
    END;
    -- Only the last 4 digits are kept. Real verification (OTP to the Aadhaar mobile) runs on the API server.
    UPDATE dbo.MobileCodeSample_BM_Member SET AadhaarLast4 = RIGHT(@AadhaarNumber, 4), AadhaarStatus = N'Submitted' WHERE MemberID = @MemberID;
    SELECT 0 AS MsgCode, N'Aadhaar details saved.' AS MsgDesc;
END;
GO

/* ------------------------------------------------ Back office (not on the app's allowed list) ------------------------------------------------ */
-- Pay or reject a claim: @Paid = 1 with the bank / UPI reference, @Paid = 0 to reject (the amount is ready to claim again).
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Claim_Settle_sp
    @ClaimID INT, @Paid BIT, @PayoutRef NVARCHAR(40) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @MemberID INT, @Amount DECIMAL(12,2);
    SELECT @MemberID = MemberID, @Amount = Amount FROM dbo.MobileCodeSample_BM_Claim WHERE ClaimID = @ClaimID AND Status = N'Processing';
    IF @MemberID IS NULL THROW 50404, N'No claim in Processing with this ID.', 1;
    UPDATE dbo.MobileCodeSample_BM_Claim SET Status = CASE WHEN @Paid = 1 THEN N'Paid' ELSE N'Rejected' END, SettledOn = SYSDATETIME(), PayoutRef = @PayoutRef
    WHERE ClaimID = @ClaimID;
    DECLARE @Body NVARCHAR(300) = CASE WHEN @Paid = 1 THEN N'₹' + FORMAT(@Amount, N'N0', N'en-IN') + N' was paid to your bank account' + ISNULL(N' (' + @PayoutRef + N')', N'') + N'.'
                                       ELSE N'Your claim of ₹' + FORMAT(@Amount, N'N0', N'en-IN') + N' was not paid. The amount is ready to claim again.' END;
    DECLARE @Title NVARCHAR(100) = CASE WHEN @Paid = 1 THEN N'Payment completed' ELSE N'Claim not paid' END;
    EXEC dbo.MobileCodeSample_BM_Notify_sp @MemberID, @Title, @Body;
END;
GO
-- Mark PAN / Aadhaar verified (1) or rejected (0); NULL leaves it as it is.
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_BM_Kyc_Verify_sp
    @Mobile NVARCHAR(15), @PanOk BIT = NULL, @AadhaarOk BIT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE dbo.MobileCodeSample_BM_Member
    SET PanStatus = CASE WHEN @PanOk IS NULL OR PanStatus <> N'Submitted' THEN PanStatus WHEN @PanOk = 1 THEN N'Verified' ELSE N'Rejected' END,
        AadhaarStatus = CASE WHEN @AadhaarOk IS NULL OR AadhaarStatus <> N'Submitted' THEN AadhaarStatus WHEN @AadhaarOk = 1 THEN N'Verified' ELSE N'Rejected' END
    WHERE Mobile = @Mobile;
    IF @@ROWCOUNT = 0 THROW 50404, N'No member with this mobile number.', 1;
END;
GO

PRINT N'BuildMate Rewards ready. Demo member: 9876543210 (Parthipan). Demo coupons: BMA900001 ... BMD900050.';
PRINT N'Add these procedures to the project''s allowed list:';
SELECT name AS AllowedProcedure FROM sys.procedures
WHERE name LIKE N'MobileCodeSample[_]BM[_]%'
  AND name NOT IN (N'MobileCodeSample_BM_Balance_Get_sp', N'MobileCodeSample_BM_Notify_sp', N'MobileCodeSample_BM_Claim_Settle_sp', N'MobileCodeSample_BM_Kyc_Verify_sp')
ORDER BY name;
GO
