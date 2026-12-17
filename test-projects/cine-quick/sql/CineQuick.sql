/* =====================================================================================================
   CineQuick - movie ticket booking sample (Increment 88)
   Run on the TEST / DEMO database that the project's SQL connection points to (not the Studio database).
   Re-runnable: tables are created when missing, procedures are CREATE OR ALTER, sample data is added once.
   Show dates are kept 7 days ahead automatically (MobileCodeSample_CQ_Demo_Refresh_sp, called by Show_Dates_sp).

   Flow: Sign in (mobile) -> Movies -> Shows (date, time) -> Seats (Seat Map) -> Summary and payment
         -> Ticket (QR) -> My bookings (cancel up to 2 hours before the show)
   Rules: 1 to 6 seats per booking; seats are held for 7 minutes until payment; a filtered unique index makes
          double booking of a seat impossible; booking closes 10 minutes before the show.
   Business results come back as MsgCode (0 = OK) and MsgDesc, as the Studio's "Call and check result" expects.
   Identity (Increment 90): every app procedure takes @UserID and @DeviceID. The Studio server fills them from the app
   session opened after Customer_SignIn_sp (user ID column "UserID" = mobile number); the app never sends them.
   Requires App sign-in in Project > Execution Mode (the setup scripts do it).
   ===================================================================================================== */
SET NOCOUNT ON;
GO

/* ------------------------------------------------ Tables ------------------------------------------------ */
IF OBJECT_ID(N'dbo.MobileCodeSample_CQ_Customer', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_CQ_Customer (
    CustomerID   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_CQ_Customer PRIMARY KEY,
    Mobile       NVARCHAR(15) NOT NULL CONSTRAINT UQ_MobileCodeSample_CQ_Customer_Mobile UNIQUE,
    CustomerName NVARCHAR(80) NOT NULL,
    CreatedOn    DATETIME2(0) NOT NULL CONSTRAINT DF_MobileCodeSample_CQ_Customer_CreatedOn DEFAULT SYSDATETIME()
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_CQ_Movie', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_CQ_Movie (
    MovieID     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_CQ_Movie PRIMARY KEY,
    Title       NVARCHAR(100) NOT NULL,
    Genre       NVARCHAR(80)  NOT NULL,
    Language    NVARCHAR(40)  NOT NULL,
    Certificate NVARCHAR(10)  NOT NULL,
    DurationMin INT           NOT NULL,
    Rating      DECIMAL(3,1)  NOT NULL,
    Votes       INT           NOT NULL,
    Synopsis    NVARCHAR(500) NOT NULL,
    CastText    NVARCHAR(200) NOT NULL,
    TagText     NVARCHAR(40)  NULL,
    IsActive    BIT           NOT NULL CONSTRAINT DF_MobileCodeSample_CQ_Movie_IsActive DEFAULT 1
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_CQ_Screen', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_CQ_Screen (
    ScreenID    INT          NOT NULL CONSTRAINT PK_MobileCodeSample_CQ_Screen PRIMARY KEY,
    ScreenName  NVARCHAR(40) NOT NULL,
    TheatreName NVARCHAR(80) NOT NULL,
    Feature     NVARCHAR(60) NOT NULL
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_CQ_ScreenSeat', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_CQ_ScreenSeat (
    ScreenID  INT          NOT NULL CONSTRAINT FK_MobileCodeSample_CQ_ScreenSeat_Screen REFERENCES dbo.MobileCodeSample_CQ_Screen(ScreenID),
    SeatCode  NVARCHAR(6)  NOT NULL,
    RowLabel  NVARCHAR(3)  NOT NULL,
    SeatNo    INT          NOT NULL,
    SeatClass NVARCHAR(20) NOT NULL,      -- Recliner / Gold / Silver
    IsBlocked BIT          NOT NULL CONSTRAINT DF_MobileCodeSample_CQ_ScreenSeat_IsBlocked DEFAULT 0,
    SortNo    INT          NOT NULL,      -- display order: back rows first (the screen is drawn at the bottom)
    CONSTRAINT PK_MobileCodeSample_CQ_ScreenSeat PRIMARY KEY (ScreenID, SeatCode)
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_CQ_Show', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_CQ_Show (
    ShowID        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_CQ_Show PRIMARY KEY,
    MovieID       INT          NOT NULL CONSTRAINT FK_MobileCodeSample_CQ_Show_Movie REFERENCES dbo.MobileCodeSample_CQ_Movie(MovieID),
    ScreenID      INT          NOT NULL CONSTRAINT FK_MobileCodeSample_CQ_Show_Screen REFERENCES dbo.MobileCodeSample_CQ_Screen(ScreenID),
    StartsAt      DATETIME2(0) NOT NULL,
    PriceRecliner DECIMAL(9,2) NOT NULL,
    PriceGold     DECIMAL(9,2) NOT NULL,
    PriceSilver   DECIMAL(9,2) NOT NULL,
    CONSTRAINT UQ_MobileCodeSample_CQ_Show_Slot UNIQUE (ScreenID, StartsAt)
);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_CQ_Booking', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_CQ_Booking (
    BookingID    INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_CQ_Booking PRIMARY KEY,
    BookingCode  NVARCHAR(12)  NULL,
    ShowID       INT           NOT NULL CONSTRAINT FK_MobileCodeSample_CQ_Booking_Show REFERENCES dbo.MobileCodeSample_CQ_Show(ShowID),
    CustomerID   INT           NOT NULL CONSTRAINT FK_MobileCodeSample_CQ_Booking_Customer REFERENCES dbo.MobileCodeSample_CQ_Customer(CustomerID),
    Status       NVARCHAR(12)  NOT NULL,   -- Held / Confirmed / Cancelled / Expired
    SeatCount    INT           NOT NULL,
    TicketAmount DECIMAL(9,2)  NOT NULL,
    FeeAmount    DECIMAL(9,2)  NOT NULL,
    TaxAmount    DECIMAL(9,2)  NOT NULL,
    TotalAmount  DECIMAL(9,2)  NOT NULL,
    PaymentMode  NVARCHAR(10)  NULL,
    HoldUntil    DATETIME2(0)  NOT NULL,
    CreatedOn    DATETIME2(0)  NOT NULL CONSTRAINT DF_MobileCodeSample_CQ_Booking_CreatedOn DEFAULT SYSDATETIME(),
    ConfirmedOn  DATETIME2(0)  NULL,
    CancelledOn  DATETIME2(0)  NULL,
    CONSTRAINT CK_MobileCodeSample_CQ_Booking_Status CHECK (Status IN (N'Held', N'Confirmed', N'Cancelled', N'Expired'))
);
GO
IF COL_LENGTH(N'dbo.MobileCodeSample_CQ_Booking', N'DeviceID') IS NULL
    ALTER TABLE dbo.MobileCodeSample_CQ_Booking ADD DeviceID NVARCHAR(128) NULL;   -- device of the app session that booked
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_MobileCodeSample_CQ_Booking_Customer')
    CREATE INDEX IX_MobileCodeSample_CQ_Booking_Customer ON dbo.MobileCodeSample_CQ_Booking (CustomerID, Status);
GO
IF OBJECT_ID(N'dbo.MobileCodeSample_CQ_BookingSeat', N'U') IS NULL
CREATE TABLE dbo.MobileCodeSample_CQ_BookingSeat (
    BookingID INT          NOT NULL CONSTRAINT FK_MobileCodeSample_CQ_BookingSeat_Booking REFERENCES dbo.MobileCodeSample_CQ_Booking(BookingID),
    ShowID    INT          NOT NULL,
    SeatCode  NVARCHAR(6)  NOT NULL,
    Price     DECIMAL(9,2) NOT NULL,
    IsActive  BIT          NOT NULL,      -- 1 while Held or Confirmed
    CONSTRAINT PK_MobileCodeSample_CQ_BookingSeat PRIMARY KEY (BookingID, SeatCode)
);
GO
-- A seat can be held or sold only once per show: concurrent bookings of the same seat fail here.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_MobileCodeSample_CQ_BookingSeat_Active')
    CREATE UNIQUE INDEX UX_MobileCodeSample_CQ_BookingSeat_Active ON dbo.MobileCodeSample_CQ_BookingSeat (ShowID, SeatCode) WHERE IsActive = 1;
GO

/* ------------------------------------------------ Sample data ------------------------------------------------ */
IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_Customer)
BEGIN
    INSERT dbo.MobileCodeSample_CQ_Customer (Mobile, CustomerName) VALUES (N'0000000000', N'Box office walk-in'), (N'9876543210', N'Priya');
END;
IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_Movie)
BEGIN
    INSERT dbo.MobileCodeSample_CQ_Movie (Title, Genre, Language, Certificate, DurationMin, Rating, Votes, Synopsis, CastText, TagText) VALUES
    (N'The Last Monsoon', N'Drama, Family', N'Tamil', N'U/A', 138, 8.6, 12450,
     N'A retired boatman and his estranged daughter return to their flooded village for one last harvest festival.', N'Arun Selvam, Meera Krishnan, Rajan Iyer', N'Trending'),
    (N'Orbit 9', N'Sci-Fi, Thriller', N'English', N'U/A', 125, 8.1, 8740,
     N'A repair crew on a failing space station has nine orbits to find out who switched off the life support.', N'Dana Cole, Vikram Rao, Lena Ortiz', N'New release'),
    (N'Kaadu Calling', N'Adventure, Family', N'Tamil', N'U', 130, 7.8, 5310,
     N'Three cousins follow an old map into the Western Ghats and find the forest is not as empty as it looks.', N'Kavin Raj, Nila Devi, Senthil Kumar', NULL),
    (N'Laugh Riot Express', N'Comedy', N'Hindi', N'U/A', 118, 7.4, 3120,
     N'A wedding band boards the wrong overnight train and has to play their way home.', N'Rohit Bhalla, Sana Mirza, Deepak Joshi', NULL);
END;
IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_Screen)
BEGIN
    INSERT dbo.MobileCodeSample_CQ_Screen (ScreenID, ScreenName, TheatreName, Feature) VALUES
    (1, N'Audi 1', N'CineQuick Anna Nagar', N'Dolby Atmos, 4K'),
    (2, N'Audi 2', N'CineQuick Anna Nagar', N'Laser, 7.1 sound');
END;
-- Seat layout (both screens): Recliner row J; Gold rows H-D; Silver rows C-A (A is nearest the screen, 10 seats).
-- Seat numbers 1-14 with gangways after 4 and 10 (Seat Map "Aisle after" = 4,10). E1 and E14: wheelchair spaces.
IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_ScreenSeat)
BEGIN
    DECLARE @rows TABLE (RowLabel NVARCHAR(3), SeatClass NVARCHAR(20), FirstNo INT, LastNo INT, SortRow INT);
    INSERT @rows VALUES (N'J', N'Recliner', 1, 14, 1), (N'H', N'Gold', 1, 14, 2), (N'G', N'Gold', 1, 14, 3), (N'F', N'Gold', 1, 14, 4),
                        (N'E', N'Gold', 1, 14, 5), (N'D', N'Gold', 1, 14, 6), (N'C', N'Silver', 1, 14, 7), (N'B', N'Silver', 1, 14, 8), (N'A', N'Silver', 3, 12, 9);
    ;WITH n AS (SELECT TOP (14) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS SeatNo FROM sys.all_objects)
    INSERT dbo.MobileCodeSample_CQ_ScreenSeat (ScreenID, SeatCode, RowLabel, SeatNo, SeatClass, IsBlocked, SortNo)
    SELECT s.ScreenID, r.RowLabel + CAST(n.SeatNo AS NVARCHAR(3)), r.RowLabel, n.SeatNo, r.SeatClass,
           CASE WHEN r.RowLabel = N'E' AND n.SeatNo IN (1, 14) THEN 1 ELSE 0 END,
           r.SortRow * 100 + n.SeatNo
    FROM dbo.MobileCodeSample_CQ_Screen s CROSS JOIN @rows r JOIN n ON n.SeatNo BETWEEN r.FirstNo AND r.LastNo;
END;
GO

/* ------------------------------------------------ Internal procedures ------------------------------------------------ */
-- Shows for today and the next 6 days (adds the missing ones; existing shows and bookings are not changed),
-- and box-office sales for the new shows so the seat map is never empty. Called by Show_Dates_sp.
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Demo_Refresh_sp
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(SYSDATETIME() AS DATE);
    DECLARE @slots TABLE (ScreenID INT, StartTime TIME(0), MovieTitle NVARCHAR(100));
    INSERT @slots VALUES (1, '10:30', N'The Last Monsoon'), (1, '14:15', N'Kaadu Calling'), (1, '18:30', N'The Last Monsoon'), (1, '22:00', N'Orbit 9'),
                         (2, '11:00', N'Orbit 9'), (2, '15:00', N'Laugh Riot Express'), (2, '18:45', N'Orbit 9'), (2, '21:45', N'Laugh Riot Express');
    DECLARE @new TABLE (ShowID INT);
    ;WITH d AS (SELECT TOP (7) DATEADD(DAY, ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1, @Today) AS ShowDate FROM sys.all_objects)
    INSERT dbo.MobileCodeSample_CQ_Show (MovieID, ScreenID, StartsAt, PriceRecliner, PriceGold, PriceSilver)
    OUTPUT inserted.ShowID INTO @new
    SELECT m.MovieID, s.ScreenID, DATEADD(MINUTE, DATEDIFF(MINUTE, '00:00', s.StartTime), CAST(d.ShowDate AS DATETIME2(0))),
           450, CASE WHEN s.StartTime >= '18:00' THEN 280 ELSE 250 END, CASE WHEN s.StartTime >= '18:00' THEN 200 ELSE 180 END
    FROM d CROSS JOIN @slots s JOIN dbo.MobileCodeSample_CQ_Movie m ON m.Title = s.MovieTitle
    WHERE NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_Show x
                      WHERE x.ScreenID = s.ScreenID AND x.StartsAt = DATEADD(MINUTE, DATEDIFF(MINUTE, '00:00', s.StartTime), CAST(d.ShowDate AS DATETIME2(0))));
    IF NOT EXISTS (SELECT 1 FROM @new) RETURN;

    -- Box-office sales: about 20% of seats (45% for evening shows), the same seats every time for a show.
    DECLARE @WalkIn INT = (SELECT CustomerID FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = N'0000000000');
    DECLARE @sold TABLE (ShowID INT, SeatCode NVARCHAR(6), Price DECIMAL(9,2));
    INSERT @sold
    SELECT sh.ShowID, ss.SeatCode, CASE ss.SeatClass WHEN N'Recliner' THEN sh.PriceRecliner WHEN N'Gold' THEN sh.PriceGold ELSE sh.PriceSilver END
    FROM @new n JOIN dbo.MobileCodeSample_CQ_Show sh ON sh.ShowID = n.ShowID
    JOIN dbo.MobileCodeSample_CQ_ScreenSeat ss ON ss.ScreenID = sh.ScreenID AND ss.IsBlocked = 0
    WHERE ABS(CHECKSUM(sh.ShowID * 31 + ss.SortNo)) % 100 < CASE WHEN CAST(sh.StartsAt AS TIME) >= '18:00' THEN 45 ELSE 20 END;
    DECLARE @booked TABLE (BookingID INT, ShowID INT);
    INSERT dbo.MobileCodeSample_CQ_Booking (BookingCode, ShowID, CustomerID, Status, SeatCount, TicketAmount, FeeAmount, TaxAmount, TotalAmount, PaymentMode, HoldUntil, ConfirmedOn)
    OUTPUT inserted.BookingID, inserted.ShowID INTO @booked
    SELECT NULL, ShowID, @WalkIn, N'Confirmed', COUNT(*), SUM(Price), 0, 0, SUM(Price), N'COUNTER', SYSDATETIME(), SYSDATETIME()
    FROM @sold GROUP BY ShowID;
    INSERT dbo.MobileCodeSample_CQ_BookingSeat (BookingID, ShowID, SeatCode, Price, IsActive)
    SELECT b.BookingID, s.ShowID, s.SeatCode, s.Price, 1 FROM @sold s JOIN @booked b ON b.ShowID = s.ShowID;
END;
GO
-- Seat holds past HoldUntil become Expired and their seats are free again.
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Hold_Expire_sp
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @gone TABLE (BookingID INT);
    UPDATE dbo.MobileCodeSample_CQ_Booking SET Status = N'Expired'
    OUTPUT inserted.BookingID INTO @gone
    WHERE Status = N'Held' AND HoldUntil < SYSDATETIME();
    UPDATE bs SET IsActive = 0 FROM dbo.MobileCodeSample_CQ_BookingSeat bs JOIN @gone g ON g.BookingID = bs.BookingID;
END;
GO

/* ------------------------------------------------ App procedures (allowed list) ------------------------------------------------ */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Customer_SignIn_sp
    @Mobile NVARCHAR(15), @CustomerName NVARCHAR(80) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @Mobile = LTRIM(RTRIM(ISNULL(@Mobile, N'')));
    SET @CustomerName = NULLIF(LTRIM(RTRIM(@CustomerName)), N'');
    IF @Mobile NOT LIKE N'[6-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' OR LEN(@Mobile) <> 10
    BEGIN
        SELECT 1 AS MsgCode, N'Enter a valid 10-digit mobile number.' AS MsgDesc, CAST(NULL AS NVARCHAR(15)) AS UserID, CAST(NULL AS NVARCHAR(80)) AS CustomerName;
        RETURN;
    END;
    IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @Mobile)
        INSERT dbo.MobileCodeSample_CQ_Customer (Mobile, CustomerName) VALUES (@Mobile, ISNULL(@CustomerName, N'Movie fan'));
    ELSE IF @CustomerName IS NOT NULL
        UPDATE dbo.MobileCodeSample_CQ_Customer SET CustomerName = @CustomerName WHERE Mobile = @Mobile;
    -- UserID: the Studio opens the app session for it (Project > Execution Mode > App sign-in, user ID column "UserID").
    SELECT 0 AS MsgCode, N'Welcome, ' + CustomerName + N'!' AS MsgDesc, Mobile AS UserID, CustomerName
    FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @Mobile;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Home_Get_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- @UserID / @DeviceID come from the app session (Increment 90): the customer is the signed-in mobile number.
    DECLARE @CustomerID INT = (SELECT CustomerID FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @UserID);
    DECLARE @Name NVARCHAR(80) = (SELECT CustomerName FROM dbo.MobileCodeSample_CQ_Customer WHERE CustomerID = @CustomerID);
    DECLARE @NextID INT, @NextText NVARCHAR(300);
    SELECT TOP (1) @NextID = b.BookingID,
           @NextText = N'Next: ' + m.Title + N' · ' + FORMAT(sh.StartsAt, N'ddd dd MMM, hh:mm tt') + N' · ' +
                       (SELECT STRING_AGG(bs.SeatCode, N', ') FROM dbo.MobileCodeSample_CQ_BookingSeat bs WHERE bs.BookingID = b.BookingID)
    FROM dbo.MobileCodeSample_CQ_Booking b
    JOIN dbo.MobileCodeSample_CQ_Show sh ON sh.ShowID = b.ShowID
    JOIN dbo.MobileCodeSample_CQ_Movie m ON m.MovieID = sh.MovieID
    WHERE b.CustomerID = @CustomerID AND b.Status = N'Confirmed' AND sh.StartsAt > SYSDATETIME()
    ORDER BY sh.StartsAt;
    SELECT N'Hi ' + ISNULL(@Name, N'there') AS Greeting,
           N'CineQuick Anna Nagar, Chennai' AS CityText,
           ISNULL(@NextText, N'') AS UpcomingText,
           CAST(CASE WHEN @NextID IS NULL THEN 0 ELSE 1 END AS BIT) AS ShowUpcoming,
           @NextID AS UpcomingBookingID;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Movie_List_sp
    @Search NVARCHAR(100) = NULL, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @Search = NULLIF(LTRIM(RTRIM(@Search)), N'');
    SELECT m.MovieID, m.Title,
           m.Genre + N' · ' + m.Language AS SubTitle,
           N'★ ' + CAST(m.Rating AS NVARCHAR(5)) + N' · ' + FORMAT(m.Votes / 1000.0, N'0.#') + N'K votes · ' + m.Certificate + N' · ' +
               CAST(m.DurationMin / 60 AS NVARCHAR(2)) + N'h ' + RIGHT(N'0' + CAST(m.DurationMin % 60 AS NVARCHAR(2)), 2) + N'm' AS InfoText,
           ISNULL(m.TagText, N'') AS TagText
    FROM dbo.MobileCodeSample_CQ_Movie m
    WHERE m.IsActive = 1
      AND EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_Show s WHERE s.MovieID = m.MovieID AND s.StartsAt > DATEADD(MINUTE, 10, SYSDATETIME()))
      AND (@Search IS NULL OR m.Title LIKE N'%' + @Search + N'%' OR m.Genre LIKE N'%' + @Search + N'%' OR m.Language LIKE N'%' + @Search + N'%')
    ORDER BY m.Rating DESC, m.Title;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Movie_Get_sp
    @MovieID INT, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT m.MovieID, m.Title,
           m.Genre + N' · ' + m.Language + N' · ' + m.Certificate + N' · ' +
               CAST(m.DurationMin / 60 AS NVARCHAR(2)) + N'h ' + RIGHT(N'0' + CAST(m.DurationMin % 60 AS NVARCHAR(2)), 2) + N'm' AS InfoLine,
           N'★ ' + CAST(m.Rating AS NVARCHAR(5)) + N'/10 · ' + FORMAT(m.Votes, N'#,##0') + N' votes' AS RatingText,
           m.Synopsis, N'Cast: ' + m.CastText AS CastText
    FROM dbo.MobileCodeSample_CQ_Movie m WHERE m.MovieID = @MovieID;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Show_Dates_sp
    @MovieID INT, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.MobileCodeSample_CQ_Demo_Refresh_sp;
    DECLARE @Today DATE = CAST(SYSDATETIME() AS DATE);
    SELECT x.ShowDate,
           CASE WHEN x.d = @Today THEN N'Today, ' + FORMAT(x.d, N'dd MMM')
                WHEN x.d = DATEADD(DAY, 1, @Today) THEN N'Tomorrow, ' + FORMAT(x.d, N'dd MMM')
                ELSE FORMAT(x.d, N'ddd, dd MMM') END AS DateText
    FROM (SELECT DISTINCT CAST(s.StartsAt AS DATE) AS d, CONVERT(NVARCHAR(10), CAST(s.StartsAt AS DATE), 23) AS ShowDate
          FROM dbo.MobileCodeSample_CQ_Show s
          WHERE s.MovieID = @MovieID AND s.StartsAt > DATEADD(MINUTE, 10, SYSDATETIME())) x
    ORDER BY x.d;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Show_List_sp
    @MovieID INT, @ShowDate NVARCHAR(10) = NULL, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    EXEC dbo.MobileCodeSample_CQ_Hold_Expire_sp;
    DECLARE @Day DATE = TRY_CONVERT(DATE, NULLIF(@ShowDate, N''), 23);
    IF @Day IS NULL
        SELECT @Day = MIN(CAST(StartsAt AS DATE)) FROM dbo.MobileCodeSample_CQ_Show WHERE MovieID = @MovieID AND StartsAt > DATEADD(MINUTE, 10, SYSDATETIME());
    SELECT sh.ShowID,
           FORMAT(sh.StartsAt, N'hh:mm tt') AS TimeText,
           sc.TheatreName + N' · ' + sc.ScreenName + N' · ' + sc.Feature AS TheatreText,
           N'Recliner ₹' + FORMAT(sh.PriceRecliner, N'0') + N' · Gold ₹' + FORMAT(sh.PriceGold, N'0') + N' · Silver ₹' + FORMAT(sh.PriceSilver, N'0') AS PriceText,
           CASE WHEN f.FreeSeats = 0 THEN N'Sold out'
                WHEN f.FreeSeats * 100 < f.TotalSeats * 30 THEN N'Filling fast · ' + CAST(f.FreeSeats AS NVARCHAR(5)) + N' left'
                ELSE N'Available · ' + CAST(f.FreeSeats AS NVARCHAR(5)) + N' seats' END AS AvailText
    FROM dbo.MobileCodeSample_CQ_Show sh
    JOIN dbo.MobileCodeSample_CQ_Screen sc ON sc.ScreenID = sh.ScreenID
    -- Free = not blocked and not in an active booking / hold. (SQL Server does not allow a subquery inside SUM, so the
    -- show's taken seats are joined in first.)
    CROSS APPLY (SELECT COUNT(*) AS TotalSeats,
                        SUM(CASE WHEN ss.IsBlocked = 0 AND taken.SeatCode IS NULL THEN 1 ELSE 0 END) AS FreeSeats
                 FROM dbo.MobileCodeSample_CQ_ScreenSeat ss
                 LEFT JOIN (SELECT DISTINCT bs.SeatCode FROM dbo.MobileCodeSample_CQ_BookingSeat bs
                            WHERE bs.ShowID = sh.ShowID AND bs.IsActive = 1) taken ON taken.SeatCode = ss.SeatCode
                 WHERE ss.ScreenID = sh.ScreenID) f
    WHERE sh.MovieID = @MovieID AND CAST(sh.StartsAt AS DATE) = @Day AND sh.StartsAt > DATEADD(MINUTE, 10, SYSDATETIME())
    ORDER BY sh.StartsAt, sc.ScreenName;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Show_Get_sp
    @ShowID INT, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT sh.ShowID, m.Title,
           FORMAT(sh.StartsAt, N'ddd, dd MMM · hh:mm tt') + N' · ' + m.Language + N' · ' + m.Certificate AS ShowText,
           sc.TheatreName + N' · ' + sc.ScreenName + N' · ' + sc.Feature AS TheatreText,
           6 AS MaxSeats
    FROM dbo.MobileCodeSample_CQ_Show sh
    JOIN dbo.MobileCodeSample_CQ_Movie m ON m.MovieID = sh.MovieID
    JOIN dbo.MobileCodeSample_CQ_Screen sc ON sc.ScreenID = sh.ScreenID
    WHERE sh.ShowID = @ShowID;
END;
GO
-- One row per seat for the Seat Map: SeatCode, RowLabel, SeatNo, Status (Available / Booked / Blocked), SeatClass, Price.
-- The customer's own unpaid hold shows as Available so the seats can be chosen again.
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Show_Seats_sp
    @ShowID INT, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- @UserID / @DeviceID come from the app session (Increment 90): the customer is the signed-in mobile number.
    DECLARE @CustomerID INT = (SELECT CustomerID FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @UserID);
    EXEC dbo.MobileCodeSample_CQ_Hold_Expire_sp;
    SELECT ss.SeatCode, ss.RowLabel, ss.SeatNo,
           CASE WHEN ss.IsBlocked = 1 THEN N'Blocked'
                WHEN EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_BookingSeat bs JOIN dbo.MobileCodeSample_CQ_Booking b ON b.BookingID = bs.BookingID
                             WHERE bs.ShowID = sh.ShowID AND bs.SeatCode = ss.SeatCode AND bs.IsActive = 1
                               AND NOT (b.Status = N'Held' AND b.CustomerID = @CustomerID)) THEN N'Booked'
                ELSE N'Available' END AS Status,
           ss.SeatClass,
           CASE ss.SeatClass WHEN N'Recliner' THEN sh.PriceRecliner WHEN N'Gold' THEN sh.PriceGold ELSE sh.PriceSilver END AS Price
    FROM dbo.MobileCodeSample_CQ_Show sh
    JOIN dbo.MobileCodeSample_CQ_ScreenSeat ss ON ss.ScreenID = sh.ScreenID
    WHERE sh.ShowID = @ShowID
    ORDER BY ss.SortNo;
END;
GO
-- Holds the chosen seats for 7 minutes. @SeatCodes: "E7,E8" (the Seat Map value).
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Booking_Hold_sp
    @ShowID INT, @SeatCodes NVARCHAR(200), @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- @UserID / @DeviceID come from the app session (Increment 90): the customer is the signed-in mobile number.
    DECLARE @CustomerID INT = (SELECT CustomerID FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @UserID);
    SET XACT_ABORT ON;
    DECLARE @Fail NVARCHAR(300);
    DECLARE @seats TABLE (SeatCode NVARCHAR(6) PRIMARY KEY);
    INSERT @seats SELECT DISTINCT LEFT(LTRIM(RTRIM(value)), 6) FROM STRING_SPLIT(ISNULL(@SeatCodes, N''), N',') WHERE LTRIM(RTRIM(value)) <> N'';
    DECLARE @Count INT = (SELECT COUNT(*) FROM @seats);
    DECLARE @ScreenID INT, @StartsAt DATETIME2(0);
    SELECT @ScreenID = ScreenID, @StartsAt = StartsAt FROM dbo.MobileCodeSample_CQ_Show WHERE ShowID = @ShowID;

    IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_Customer WHERE CustomerID = @CustomerID) SET @Fail = N'Sign in again to book tickets.';
    ELSE IF @ScreenID IS NULL SET @Fail = N'This show is no longer available.';
    ELSE IF @StartsAt <= DATEADD(MINUTE, 10, SYSDATETIME()) SET @Fail = N'Booking for this show has closed. Pick a later show.';
    ELSE IF @Count = 0 SET @Fail = N'Select at least one seat.';
    ELSE IF @Count > 6 SET @Fail = N'You can book up to 6 seats at a time.';
    ELSE IF EXISTS (SELECT 1 FROM @seats s WHERE NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_ScreenSeat ss WHERE ss.ScreenID = @ScreenID AND ss.SeatCode = s.SeatCode))
        SET @Fail = N'Seat ' + (SELECT TOP (1) s.SeatCode FROM @seats s WHERE NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_ScreenSeat ss WHERE ss.ScreenID = @ScreenID AND ss.SeatCode = s.SeatCode)) + N' is not on this screen.';
    ELSE IF EXISTS (SELECT 1 FROM @seats s JOIN dbo.MobileCodeSample_CQ_ScreenSeat ss ON ss.ScreenID = @ScreenID AND ss.SeatCode = s.SeatCode WHERE ss.IsBlocked = 1)
        SET @Fail = N'Seat ' + (SELECT TOP (1) s.SeatCode FROM @seats s JOIN dbo.MobileCodeSample_CQ_ScreenSeat ss ON ss.ScreenID = @ScreenID AND ss.SeatCode = s.SeatCode WHERE ss.IsBlocked = 1) + N' cannot be booked.';
    IF @Fail IS NOT NULL
    BEGIN
        SELECT 1 AS MsgCode, @Fail AS MsgDesc, CAST(NULL AS INT) AS BookingID;
        RETURN;
    END;

    EXEC dbo.MobileCodeSample_CQ_Hold_Expire_sp;
    BEGIN TRY
        BEGIN TRANSACTION;
        -- A new choice replaces this customer's earlier unpaid hold for the same show.
        DECLARE @old TABLE (BookingID INT);
        UPDATE dbo.MobileCodeSample_CQ_Booking SET Status = N'Expired'
        OUTPUT inserted.BookingID INTO @old
        WHERE ShowID = @ShowID AND CustomerID = @CustomerID AND Status = N'Held';
        UPDATE bs SET IsActive = 0 FROM dbo.MobileCodeSample_CQ_BookingSeat bs JOIN @old o ON o.BookingID = bs.BookingID;

        DECLARE @Taken NVARCHAR(100) = (SELECT STRING_AGG(s.SeatCode, N', ') FROM @seats s
                                        WHERE EXISTS (SELECT 1 FROM dbo.MobileCodeSample_CQ_BookingSeat bs WITH (UPDLOCK, HOLDLOCK)
                                                      WHERE bs.ShowID = @ShowID AND bs.SeatCode = s.SeatCode AND bs.IsActive = 1));
        IF @Taken IS NOT NULL
        BEGIN
            ROLLBACK TRANSACTION;
            SELECT 1 AS MsgCode, N'Seat ' + @Taken + N' was just booked by someone else. Pick another seat.' AS MsgDesc, CAST(NULL AS INT) AS BookingID;
            RETURN;
        END;

        DECLARE @priced TABLE (SeatCode NVARCHAR(6), Price DECIMAL(9,2));
        INSERT @priced
        SELECT s.SeatCode, CASE ss.SeatClass WHEN N'Recliner' THEN sh.PriceRecliner WHEN N'Gold' THEN sh.PriceGold ELSE sh.PriceSilver END
        FROM @seats s JOIN dbo.MobileCodeSample_CQ_ScreenSeat ss ON ss.ScreenID = @ScreenID AND ss.SeatCode = s.SeatCode
        JOIN dbo.MobileCodeSample_CQ_Show sh ON sh.ShowID = @ShowID;
        DECLARE @Tickets DECIMAL(9,2) = (SELECT SUM(Price) FROM @priced);
        DECLARE @Fee DECIMAL(9,2) = 30 * @Count;                       -- convenience fee per ticket
        DECLARE @Tax DECIMAL(9,2) = ROUND(@Fee * 0.18, 2);              -- GST on the fee
        DECLARE @ids TABLE (BookingID INT);
        INSERT dbo.MobileCodeSample_CQ_Booking (ShowID, CustomerID, Status, SeatCount, TicketAmount, FeeAmount, TaxAmount, TotalAmount, HoldUntil, DeviceID)
        OUTPUT inserted.BookingID INTO @ids
        VALUES (@ShowID, @CustomerID, N'Held', @Count, @Tickets, @Fee, @Tax, @Tickets + @Fee + @Tax, DATEADD(MINUTE, 7, SYSDATETIME()), @DeviceID);
        DECLARE @BookingID INT = (SELECT BookingID FROM @ids);
        INSERT dbo.MobileCodeSample_CQ_BookingSeat (BookingID, ShowID, SeatCode, Price, IsActive)
        SELECT @BookingID, @ShowID, SeatCode, Price, 1 FROM @priced;
        COMMIT TRANSACTION;
        SELECT 0 AS MsgCode, N'Seats held for 7 minutes. Complete the payment to confirm.' AS MsgDesc, @BookingID AS BookingID;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        IF ERROR_NUMBER() IN (2601, 2627)   -- the same seat taken at the same moment (unique active-seat index)
            SELECT 1 AS MsgCode, N'One of these seats was just booked by someone else. Pick another seat.' AS MsgDesc, CAST(NULL AS INT) AS BookingID;
        ELSE
            THROW;
    END CATCH;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Booking_Summary_sp
    @BookingID INT, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- @UserID / @DeviceID come from the app session (Increment 90): the customer is the signed-in mobile number.
    DECLARE @CustomerID INT = (SELECT CustomerID FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @UserID);
    EXEC dbo.MobileCodeSample_CQ_Hold_Expire_sp;
    SELECT b.BookingID, m.Title,
           FORMAT(sh.StartsAt, N'ddd, dd MMM · hh:mm tt') AS ShowText,
           sc.TheatreName + N' · ' + sc.ScreenName AS TheatreText,
           (SELECT STRING_AGG(x.ClassSeats, N'  |  ') FROM (
                SELECT ss.SeatClass + N': ' + STRING_AGG(bs.SeatCode, N', ') WITHIN GROUP (ORDER BY ss.SortNo) AS ClassSeats
                FROM dbo.MobileCodeSample_CQ_BookingSeat bs JOIN dbo.MobileCodeSample_CQ_ScreenSeat ss ON ss.ScreenID = sh.ScreenID AND ss.SeatCode = bs.SeatCode
                WHERE bs.BookingID = b.BookingID GROUP BY ss.SeatClass) x) AS SeatsText,
           CAST(b.SeatCount AS NVARCHAR(3)) + CASE WHEN b.SeatCount = 1 THEN N' ticket' ELSE N' tickets' END AS TicketCountText,
           N'₹' + FORMAT(b.TicketAmount, N'#,##0.00') AS TicketAmountText,
           N'₹' + FORMAT(b.FeeAmount, N'#,##0.00') AS FeeText,
           N'₹' + FORMAT(b.TaxAmount, N'#,##0.00') AS TaxText,
           N'₹' + FORMAT(b.TotalAmount, N'#,##0.00') AS TotalText,
           CASE WHEN b.Status = N'Held' THEN N'Seats held until ' + FORMAT(b.HoldUntil, N'hh:mm tt') + N'. Pay before then to confirm.'
                WHEN b.Status = N'Expired' THEN N'Your seat hold expired. Go back and select seats again.'
                ELSE N'This booking is ' + LOWER(b.Status) + N'.' END AS HoldText,
           N'Pay ₹' + FORMAT(b.TotalAmount, N'#,##0.00') AS PayText,
           CAST(CASE WHEN b.Status = N'Held' THEN 1 ELSE 0 END AS BIT) AS CanPay
    FROM dbo.MobileCodeSample_CQ_Booking b
    JOIN dbo.MobileCodeSample_CQ_Show sh ON sh.ShowID = b.ShowID
    JOIN dbo.MobileCodeSample_CQ_Movie m ON m.MovieID = sh.MovieID
    JOIN dbo.MobileCodeSample_CQ_Screen sc ON sc.ScreenID = sh.ScreenID
    WHERE b.BookingID = @BookingID AND b.CustomerID = @CustomerID;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Booking_Confirm_sp
    @BookingID INT, @PaymentMode NVARCHAR(10), @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- @UserID / @DeviceID come from the app session (Increment 90): the customer is the signed-in mobile number.
    DECLARE @CustomerID INT = (SELECT CustomerID FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @UserID);
    EXEC dbo.MobileCodeSample_CQ_Hold_Expire_sp;
    DECLARE @Status NVARCHAR(12) = (SELECT Status FROM dbo.MobileCodeSample_CQ_Booking WHERE BookingID = @BookingID AND CustomerID = @CustomerID);
    DECLARE @Fail NVARCHAR(300) =
        CASE WHEN @Status IS NULL THEN N'Booking not found.'
             WHEN ISNULL(@PaymentMode, N'') NOT IN (N'UPI', N'CARD', N'COUNTER') THEN N'Choose a payment method.'
             WHEN @Status = N'Expired' THEN N'Your seat hold expired. Go back and select seats again.'
             WHEN @Status = N'Confirmed' THEN N'This booking is already confirmed.'
             WHEN @Status <> N'Held' THEN N'This booking cannot be paid.' END;
    IF @Fail IS NOT NULL
    BEGIN
        SELECT 1 AS MsgCode, @Fail AS MsgDesc, CAST(NULL AS INT) AS BookingID, CAST(NULL AS NVARCHAR(12)) AS BookingCode;
        RETURN;
    END;
    -- Demo payment: always succeeds (a real app calls the payment gateway first).
    UPDATE dbo.MobileCodeSample_CQ_Booking
    SET Status = N'Confirmed', PaymentMode = @PaymentMode, ConfirmedOn = SYSDATETIME(), BookingCode = N'CQ' + FORMAT(@BookingID, N'000000')
    WHERE BookingID = @BookingID AND Status = N'Held';
    SELECT 0 AS MsgCode, N'Booking confirmed. Enjoy the show!' AS MsgDesc, @BookingID AS BookingID, N'CQ' + FORMAT(@BookingID, N'000000') AS BookingCode;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Booking_Get_sp
    @BookingID INT, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- @UserID / @DeviceID come from the app session (Increment 90): the customer is the signed-in mobile number.
    DECLARE @CustomerID INT = (SELECT CustomerID FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @UserID);
    SELECT b.BookingID, ISNULL(b.BookingCode, N'') AS BookingCode, m.Title,
           FORMAT(sh.StartsAt, N'ddd, dd MMM yyyy · hh:mm tt') AS ShowText,
           sc.TheatreName + N' · ' + sc.ScreenName + N' · ' + sc.Feature AS TheatreText,
           (SELECT STRING_AGG(bs.SeatCode, N', ') FROM dbo.MobileCodeSample_CQ_BookingSeat bs WHERE bs.BookingID = b.BookingID) AS SeatsText,
           N'₹' + FORMAT(b.TotalAmount, N'#,##0.00') + ISNULL(N' · ' + CASE b.PaymentMode WHEN N'UPI' THEN N'UPI' WHEN N'CARD' THEN N'Card' WHEN N'COUNTER' THEN N'Pay at counter' END, N'') AS AmountText,
           CASE WHEN b.Status = N'Confirmed' AND sh.StartsAt < SYSDATETIME() THEN N'Watched' ELSE b.Status END AS StatusText,
           N'CINEQUICK|' + ISNULL(b.BookingCode, N'') + N'|' + CAST(sh.ShowID AS NVARCHAR(10)) + N'|' +
               (SELECT STRING_AGG(bs.SeatCode, N',') FROM dbo.MobileCodeSample_CQ_BookingSeat bs WHERE bs.BookingID = b.BookingID) AS QrValue,
           CAST(CASE WHEN b.Status = N'Confirmed' AND sh.StartsAt > DATEADD(HOUR, 2, SYSDATETIME()) THEN 1 ELSE 0 END AS BIT) AS ShowCancel,
           CAST(CASE WHEN b.Status = N'Confirmed' AND sh.StartsAt > SYSDATETIME() THEN 1 ELSE 0 END AS BIT) AS ShowQr,
           CASE WHEN b.Status = N'Cancelled' THEN N'Cancelled on ' + FORMAT(b.CancelledOn, N'dd MMM, hh:mm tt') + N'. Ticket amount refunded (demo).'
                WHEN b.Status = N'Confirmed' AND sh.StartsAt > DATEADD(HOUR, 2, SYSDATETIME()) THEN N'You can cancel up to 2 hours before the show. Convenience fee is not refunded.'
                WHEN b.Status = N'Confirmed' AND sh.StartsAt > SYSDATETIME() THEN N'Show this QR code at the entrance.'
                ELSE N'' END AS NoteText
    FROM dbo.MobileCodeSample_CQ_Booking b
    JOIN dbo.MobileCodeSample_CQ_Show sh ON sh.ShowID = b.ShowID
    JOIN dbo.MobileCodeSample_CQ_Movie m ON m.MovieID = sh.MovieID
    JOIN dbo.MobileCodeSample_CQ_Screen sc ON sc.ScreenID = sh.ScreenID
    WHERE b.BookingID = @BookingID AND b.CustomerID = @CustomerID AND b.Status IN (N'Confirmed', N'Cancelled');
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Booking_Cancel_sp
    @BookingID INT, @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- @UserID / @DeviceID come from the app session (Increment 90): the customer is the signed-in mobile number.
    DECLARE @CustomerID INT = (SELECT CustomerID FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @UserID);
    SET XACT_ABORT ON;
    DECLARE @Status NVARCHAR(12), @StartsAt DATETIME2(0), @Refund DECIMAL(9,2);
    SELECT @Status = b.Status, @StartsAt = sh.StartsAt, @Refund = b.TicketAmount
    FROM dbo.MobileCodeSample_CQ_Booking b JOIN dbo.MobileCodeSample_CQ_Show sh ON sh.ShowID = b.ShowID
    WHERE b.BookingID = @BookingID AND b.CustomerID = @CustomerID;
    DECLARE @Fail NVARCHAR(300) =
        CASE WHEN @Status IS NULL THEN N'Booking not found.'
             WHEN @Status = N'Cancelled' THEN N'This booking is already cancelled.'
             WHEN @Status <> N'Confirmed' THEN N'Only confirmed bookings can be cancelled.'
             WHEN @StartsAt <= DATEADD(HOUR, 2, SYSDATETIME()) THEN N'Cancellation closes 2 hours before the show.' END;
    IF @Fail IS NOT NULL
    BEGIN
        SELECT 1 AS MsgCode, @Fail AS MsgDesc;
        RETURN;
    END;
    BEGIN TRANSACTION;
    UPDATE dbo.MobileCodeSample_CQ_Booking SET Status = N'Cancelled', CancelledOn = SYSDATETIME() WHERE BookingID = @BookingID;
    UPDATE dbo.MobileCodeSample_CQ_BookingSeat SET IsActive = 0 WHERE BookingID = @BookingID;
    COMMIT TRANSACTION;
    SELECT 0 AS MsgCode, N'Booking cancelled. ₹' + FORMAT(@Refund, N'#,##0.00') + N' will be refunded (demo).' AS MsgDesc;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_CQ_Booking_List_sp
    @UserID NVARCHAR(128) = NULL, @DeviceID NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- @UserID / @DeviceID come from the app session (Increment 90): the customer is the signed-in mobile number.
    DECLARE @CustomerID INT = (SELECT CustomerID FROM dbo.MobileCodeSample_CQ_Customer WHERE Mobile = @UserID);
    SELECT b.BookingID, m.Title,
           FORMAT(sh.StartsAt, N'ddd dd MMM, hh:mm tt') + N' · ' + sc.ScreenName AS SubTitle,
           N'Seats ' + (SELECT STRING_AGG(bs.SeatCode, N', ') FROM dbo.MobileCodeSample_CQ_BookingSeat bs WHERE bs.BookingID = b.BookingID)
               + N' · ₹' + FORMAT(b.TotalAmount, N'#,##0.00') AS InfoText,
           CASE WHEN b.Status = N'Cancelled' THEN N'Cancelled' WHEN sh.StartsAt < SYSDATETIME() THEN N'Watched' ELSE N'Upcoming' END AS StatusText
    FROM dbo.MobileCodeSample_CQ_Booking b
    JOIN dbo.MobileCodeSample_CQ_Show sh ON sh.ShowID = b.ShowID
    JOIN dbo.MobileCodeSample_CQ_Movie m ON m.MovieID = sh.MovieID
    JOIN dbo.MobileCodeSample_CQ_Screen sc ON sc.ScreenID = sh.ScreenID
    WHERE b.CustomerID = @CustomerID AND b.Status IN (N'Confirmed', N'Cancelled')
    -- Upcoming first (soonest first), then watched and cancelled (latest first).
    ORDER BY CASE WHEN b.Status = N'Confirmed' AND sh.StartsAt >= SYSDATETIME() THEN 0 ELSE 1 END,
             CASE WHEN b.Status = N'Confirmed' AND sh.StartsAt >= SYSDATETIME() THEN sh.StartsAt END ASC,
             sh.StartsAt DESC;
END;
GO

EXEC dbo.MobileCodeSample_CQ_Demo_Refresh_sp;
GO
PRINT N'CineQuick ready. Demo customer: 9876543210 (Priya). Add these procedures to the project''s allowed list:';
SELECT name AS AllowedProcedure FROM sys.procedures
WHERE name LIKE N'MobileCodeSample[_]CQ[_]%' AND name NOT IN (N'MobileCodeSample_CQ_Demo_Refresh_sp', N'MobileCodeSample_CQ_Hold_Expire_sp')
ORDER BY name;
GO
