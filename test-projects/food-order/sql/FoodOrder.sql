/* =====================================================================
   QuickBite Food Order Demo - test project for React Native Low-Code Studio
   One script: tables, sample (mock) data and stored procedures.
   Run in an ISOLATED DEVELOPMENT database only (the one listed in RNLCS_SQL_TEST_DATABASES).
   Safe to re-run: drops and recreates the demo objects. SQL Server 2016 SP1+ (CREATE OR ALTER).

   Flow:
     Sign in with mobile number + OTP (demo: no SMS is sent; the OTP is shown in the app message)
     -> restaurants -> menu (tap an item to add it) -> cart (bill, address, payment) -> place order
     -> track the order on the map (status moves on by itself, see DemoStageSeconds) -> rate the order.

   Order status is worked out from the time the order was placed (no background job):
     0 PLACED -> 1 ACCEPTED -> 2 PREPARING -> 3 ON_THE_WAY (rider moves on the map) -> 4 DELIVERED
     Each stage lasts DemoStageSeconds (setting, default 20); the ride lasts two stages.

   Procedures that change data return ONE result set whose first row has
     MsgCode  0 = success, 1 = business / validation error
     MsgDesc  a message that can be shown to the user as is
   Parameter types are NVARCHAR / INT only (what the Studio SQL test runner accepts).
   Sample customer: 9876543210 (any 10-digit number signs up a new customer).

   Pictures (restaurant cover, menu item photo): each restaurant and menu item has an ImageKey. The procedures return
   ImageUrl from MobileCodeSample_FD_fn_ImageUrl:
     - setting ImageBaseUrl empty (demo): a data URL of the picture stored in MobileCodeSample_FD_Image
       (run sql/FoodOrder_Images.sql after this script; the table is kept when this script is run again);
     - setting ImageBaseUrl = 'https://your-host/food-images/': that URL + ImageKey + '.jpg' (put your own photos
       there; the demo pictures are in test-projects/food-order/images/).
   ===================================================================== */
SET NOCOUNT ON;
GO

IF OBJECT_ID('MobileCodeSample_FD_Rating', 'U')    IS NOT NULL DROP TABLE MobileCodeSample_FD_Rating;
IF OBJECT_ID('MobileCodeSample_FD_OrderItem', 'U') IS NOT NULL DROP TABLE MobileCodeSample_FD_OrderItem;
IF OBJECT_ID('MobileCodeSample_FD_Order', 'U')     IS NOT NULL DROP TABLE MobileCodeSample_FD_Order;
IF OBJECT_ID('MobileCodeSample_FD_Cart', 'U')      IS NOT NULL DROP TABLE MobileCodeSample_FD_Cart;
IF OBJECT_ID('MobileCodeSample_FD_MenuItem', 'U')  IS NOT NULL DROP TABLE MobileCodeSample_FD_MenuItem;
IF OBJECT_ID('MobileCodeSample_FD_Restaurant', 'U') IS NOT NULL DROP TABLE MobileCodeSample_FD_Restaurant;
IF OBJECT_ID('MobileCodeSample_FD_Otp', 'U')       IS NOT NULL DROP TABLE MobileCodeSample_FD_Otp;
IF OBJECT_ID('MobileCodeSample_FD_Customer', 'U')  IS NOT NULL DROP TABLE MobileCodeSample_FD_Customer;
IF OBJECT_ID('MobileCodeSample_FD_Setting', 'U')   IS NOT NULL DROP TABLE MobileCodeSample_FD_Setting;
GO

/* Pictures stored in the database (demo). Not dropped by this script: sql/FoodOrder_Images.sql fills it. */
IF OBJECT_ID('MobileCodeSample_FD_Image', 'U') IS NULL
CREATE TABLE MobileCodeSample_FD_Image (
    ImageKey      NVARCHAR(60)  NOT NULL CONSTRAINT PK_MobileCodeSample_FD_Image PRIMARY KEY,
    ContentType   NVARCHAR(40)  NOT NULL,
    ContentBase64 NVARCHAR(MAX) NOT NULL
);

CREATE TABLE MobileCodeSample_FD_Setting (
    SettingKey   NVARCHAR(50)  NOT NULL CONSTRAINT PK_MobileCodeSample_FD_Setting PRIMARY KEY,
    SettingValue NVARCHAR(200) NOT NULL
);

CREATE TABLE MobileCodeSample_FD_Customer (
    CustomerID   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_FD_Customer PRIMARY KEY,
    Mobile       NVARCHAR(10)      NOT NULL CONSTRAINT UQ_MobileCodeSample_FD_Customer_Mobile UNIQUE,
    CustomerName NVARCHAR(100)     NULL,
    Address      NVARCHAR(300)     NULL,
    CreatedAt    DATETIME2(0)      NOT NULL CONSTRAINT DF_MobileCodeSample_FD_Customer_At DEFAULT SYSDATETIME()
);

/* One-time passwords. Demo only: the code is stored as is and shown in the app (no SMS gateway). */
CREATE TABLE MobileCodeSample_FD_Otp (
    OtpID        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_FD_Otp PRIMARY KEY,
    Mobile       NVARCHAR(10)      NOT NULL,
    Code         NCHAR(4)          NOT NULL,
    CreatedAt    DATETIME2(0)      NOT NULL,
    ExpiresAt    DATETIME2(0)      NOT NULL,
    Attempts     INT               NOT NULL CONSTRAINT DF_MobileCodeSample_FD_Otp_Attempts DEFAULT 0,
    UsedAt       DATETIME2(0)      NULL
);
CREATE INDEX IX_MobileCodeSample_FD_Otp_Mobile ON MobileCodeSample_FD_Otp (Mobile, CreatedAt DESC);

CREATE TABLE MobileCodeSample_FD_Restaurant (
    RestaurantID    INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_FD_Restaurant PRIMARY KEY,
    RestaurantName  NVARCHAR(100) NOT NULL,
    Cuisine         NVARCHAR(100) NOT NULL,
    Area            NVARCHAR(60)  NOT NULL,
    Rating          DECIMAL(2,1)  NOT NULL,
    RatingCount     INT           NOT NULL,
    DeliveryMinutes INT           NOT NULL,
    CostForTwo      INT           NOT NULL,
    OfferText       NVARCHAR(60)  NULL,
    IsOpen          BIT           NOT NULL,
    OpensText       NVARCHAR(60)  NULL,
    RouteNo         INT           NOT NULL CONSTRAINT CK_MobileCodeSample_FD_Restaurant_Route CHECK (RouteNo BETWEEN 1 AND 4),
    ImageKey        NVARCHAR(60)  NULL           -- cover picture (see ImageUrl)
);

CREATE TABLE MobileCodeSample_FD_MenuItem (
    ItemID        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_FD_MenuItem PRIMARY KEY,
    RestaurantID  INT           NOT NULL CONSTRAINT FK_MobileCodeSample_FD_MenuItem_Restaurant REFERENCES MobileCodeSample_FD_Restaurant (RestaurantID),
    Category      NVARCHAR(60)  NOT NULL,
    ItemName      NVARCHAR(100) NOT NULL,
    Description   NVARCHAR(200) NULL,
    Price         INT           NOT NULL,
    IsVeg         BIT           NOT NULL,
    IsBestseller  BIT           NOT NULL CONSTRAINT DF_MobileCodeSample_FD_MenuItem_Best DEFAULT 0,
    IsAvailable   BIT           NOT NULL CONSTRAINT DF_MobileCodeSample_FD_MenuItem_Avail DEFAULT 1,
    SortNo        INT           NOT NULL,
    ImageKey      NVARCHAR(60)  NULL             -- item picture (see ImageUrl)
);

/* The cart holds items from one restaurant at a time. */
CREATE TABLE MobileCodeSample_FD_Cart (
    CustomerID   INT NOT NULL CONSTRAINT FK_MobileCodeSample_FD_Cart_Customer REFERENCES MobileCodeSample_FD_Customer (CustomerID),
    ItemID       INT NOT NULL CONSTRAINT FK_MobileCodeSample_FD_Cart_Item REFERENCES MobileCodeSample_FD_MenuItem (ItemID),
    Qty          INT NOT NULL CONSTRAINT CK_MobileCodeSample_FD_Cart_Qty CHECK (Qty BETWEEN 1 AND 10),
    AddedAt      DATETIME2(0) NOT NULL CONSTRAINT DF_MobileCodeSample_FD_Cart_At DEFAULT SYSDATETIME(),
    CONSTRAINT PK_MobileCodeSample_FD_Cart PRIMARY KEY (CustomerID, ItemID)
);

CREATE TABLE MobileCodeSample_FD_Order (
    OrderID       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_FD_Order PRIMARY KEY,
    OrderNo       NVARCHAR(20)  NOT NULL CONSTRAINT UQ_MobileCodeSample_FD_Order_No UNIQUE,
    CustomerID    INT           NOT NULL CONSTRAINT FK_MobileCodeSample_FD_Order_Customer REFERENCES MobileCodeSample_FD_Customer (CustomerID),
    RestaurantID  INT           NOT NULL CONSTRAINT FK_MobileCodeSample_FD_Order_Restaurant REFERENCES MobileCodeSample_FD_Restaurant (RestaurantID),
    ItemTotal     INT           NOT NULL,
    DeliveryFee   INT           NOT NULL,
    Taxes         INT           NOT NULL,
    ToPay         INT           NOT NULL,
    PaymentMode   NVARCHAR(10)  NOT NULL CONSTRAINT CK_MobileCodeSample_FD_Order_Pay CHECK (PaymentMode IN (N'COD', N'UPI')),
    Address       NVARCHAR(300) NOT NULL,
    Instructions  NVARCHAR(200) NULL,
    RiderName     NVARCHAR(60)  NOT NULL,
    RiderPhone    NVARCHAR(15)  NOT NULL,
    PlacedAt      DATETIME2(0)  NOT NULL
);

CREATE TABLE MobileCodeSample_FD_OrderItem (
    OrderID   INT NOT NULL CONSTRAINT FK_MobileCodeSample_FD_OrderItem_Order REFERENCES MobileCodeSample_FD_Order (OrderID),
    ItemID    INT NOT NULL,
    ItemName  NVARCHAR(100) NOT NULL,
    Qty       INT NOT NULL,
    Price     INT NOT NULL,
    CONSTRAINT PK_MobileCodeSample_FD_OrderItem PRIMARY KEY (OrderID, ItemID)
);

CREATE TABLE MobileCodeSample_FD_Rating (
    OrderID        INT NOT NULL CONSTRAINT PK_MobileCodeSample_FD_Rating PRIMARY KEY
                   CONSTRAINT FK_MobileCodeSample_FD_Rating_Order REFERENCES MobileCodeSample_FD_Order (OrderID),
    FoodRating     INT NOT NULL CONSTRAINT CK_MobileCodeSample_FD_Rating_Food CHECK (FoodRating BETWEEN 1 AND 5),
    DeliveryRating INT NOT NULL CONSTRAINT CK_MobileCodeSample_FD_Rating_Delivery CHECK (DeliveryRating BETWEEN 1 AND 5),
    Remarks        NVARCHAR(500) NULL,
    RatedAt        DATETIME2(0) NOT NULL
);
GO

/* ---------- Sample data ---------- */
INSERT INTO MobileCodeSample_FD_Setting (SettingKey, SettingValue) VALUES
 (N'DemoStageSeconds', N'20'),     -- each order stage lasts this long (demo speed); the ride lasts two stages
 (N'DeliveryFee',      N'30'),
 (N'TaxPercent',       N'5'),
 (N'OtpMinutes',       N'5'),      -- an OTP is valid this long
 (N'ImageBaseUrl',     N'');       -- empty: pictures from MobileCodeSample_FD_Image; or https://your-host/food-images/

INSERT INTO MobileCodeSample_FD_Customer (Mobile, CustomerName, Address) VALUES
 (N'9876543210', N'Priya', N'Flat 4B, Lotus Apartments, 12 Park Road, Anna Nagar, Chennai 600040');

INSERT INTO MobileCodeSample_FD_Restaurant (RestaurantName, Cuisine, Area, Rating, RatingCount, DeliveryMinutes, CostForTwo, OfferText, IsOpen, OpensText, RouteNo) VALUES
 (N'Spice Route Biryani', N'Biryani, Mughlai',     N'Anna Nagar',   4.4, 2140, 30, 350, N'40% OFF up to 80', 1, NULL, 1),
 (N'Dosa Corner',         N'South Indian',         N'T. Nagar',     4.6, 3810, 20, 200, N'Free delivery',    1, NULL, 2),
 (N'Pizza Piazza',        N'Pizzas, Italian',      N'Adyar',        4.2, 1260, 35, 500, N'Buy 1 Get 1',      1, NULL, 3),
 (N'Green Bowl',          N'Salads, Healthy',      N'Velachery',    4.3,  640, 25, 300, NULL,                1, NULL, 4),
 (N'Sugar and Spoon',     N'Desserts, Ice Cream',  N'Mylapore',     4.5,  980, 25, 250, N'20% OFF',          1, NULL, 2),
 (N'Wok This Way',        N'Chinese, Asian',       N'Nungambakkam', 4.1,  720, 40, 450, NULL,                0, N'Opens at 7 PM', 1);

INSERT INTO MobileCodeSample_FD_MenuItem (RestaurantID, Category, ItemName, Description, Price, IsVeg, IsBestseller, IsAvailable, SortNo) VALUES
 (1, N'Biryani',  N'Chicken Dum Biryani',      N'Slow-cooked basmati rice with tender chicken, raita and salna', 249, 0, 1, 1, 1),
 (1, N'Biryani',  N'Mutton Biryani',           N'Seeraga samba rice with mutton, served with brinjal curry',     349, 0, 0, 1, 2),
 (1, N'Biryani',  N'Veg Biryani',              N'Mixed vegetables and paneer with fragrant rice',                199, 1, 0, 1, 3),
 (1, N'Starters', N'Chicken 65',               N'Crispy spicy fried chicken',                                    189, 0, 1, 1, 4),
 (1, N'Desserts', N'Bread Halwa',              N'Rich bread pudding with ghee and nuts',                          89, 1, 0, 1, 5),
 (2, N'Dosa',     N'Masala Dosa',              N'Crisp dosa with potato masala, chutneys and sambar',             90, 1, 1, 1, 1),
 (2, N'Dosa',     N'Ghee Roast',               N'Paper-thin dosa roasted in ghee',                               110, 1, 0, 1, 2),
 (2, N'Idli',     N'Idli (2) with Vada',       N'Soft idlis and a medu vada with chutneys',                       70, 1, 1, 1, 3),
 (2, N'Meals',    N'Mini Meals',               N'Rice, sambar, rasam, 2 poriyal, curd and payasam',              150, 1, 0, 1, 4),
 (2, N'Drinks',   N'Filter Coffee',            N'Strong South Indian filter coffee',                              40, 1, 0, 1, 5),
 (3, N'Pizza',    N'Margherita',               N'Tomato, mozzarella and basil',                                  249, 1, 1, 1, 1),
 (3, N'Pizza',    N'Farmhouse',                N'Onion, capsicum, tomato and mushroom',                          329, 1, 0, 1, 2),
 (3, N'Pizza',    N'Pepper Chicken',           N'Pepper chicken, onion and jalapeno',                            379, 0, 1, 1, 3),
 (3, N'Sides',    N'Garlic Bread',             N'Toasted with garlic butter and herbs',                          129, 1, 0, 1, 4),
 (3, N'Sides',    N'Pasta Alfredo',            N'Penne in a creamy white sauce',                                 229, 1, 0, 0, 5),
 (4, N'Bowls',    N'Quinoa Power Bowl',        N'Quinoa, chickpeas, greens and lemon dressing',                  279, 1, 1, 1, 1),
 (4, N'Bowls',    N'Grilled Chicken Bowl',     N'Herb grilled chicken, brown rice and veggies',                  319, 0, 0, 1, 2),
 (4, N'Salads',   N'Greek Salad',              N'Cucumber, olives, tomato and feta',                             229, 1, 0, 1, 3),
 (4, N'Drinks',   N'Cold-pressed Juice',       N'Orange, carrot and ginger',                                     149, 1, 0, 1, 4),
 (5, N'Desserts', N'Chocolate Brownie',        N'Warm fudgy brownie',                                            129, 1, 1, 1, 1),
 (5, N'Desserts', N'Gulab Jamun (2)',          N'Soft dumplings in rose syrup',                                   79, 1, 0, 1, 2),
 (5, N'Ice Cream',N'Tender Coconut Scoop',     N'Natural tender coconut ice cream',                               99, 1, 1, 1, 3),
 (5, N'Cakes',    N'Red Velvet Slice',         N'Cream cheese frosting',                                         149, 1, 0, 1, 4),
 (6, N'Mains',    N'Hakka Noodles',            N'Wok-tossed noodles with vegetables',                            199, 1, 1, 1, 1),
 (6, N'Mains',    N'Chilli Chicken',           N'Spicy Indo-Chinese chicken',                                    249, 0, 1, 1, 2),
 (6, N'Mains',    N'Veg Fried Rice',           N'Classic fried rice with vegetables',                            179, 1, 0, 1, 3);

-- Pictures: one cover per restaurant, one picture per menu item.
UPDATE r SET ImageKey = k.ImageKey FROM MobileCodeSample_FD_Restaurant r JOIN (VALUES (1, N'spice-route-biryani'), (2, N'dosa-corner'), (3, N'pizza-piazza'), (4, N'green-bowl'), (5, N'sugar-and-spoon'), (6, N'wok-this-way')) k (RestaurantID, ImageKey) ON k.RestaurantID = r.RestaurantID;
UPDATE m SET ImageKey = k.ImageKey FROM MobileCodeSample_FD_MenuItem m JOIN (VALUES
 (1, N'chicken-biryani'), (2, N'mutton-biryani'), (3, N'veg-biryani'), (4, N'chicken-65'),
 (5, N'bread-halwa'), (6, N'masala-dosa'), (7, N'ghee-roast'), (8, N'idli-vada'),
 (9, N'mini-meals'), (10, N'filter-coffee'), (11, N'margherita'), (12, N'farmhouse'),
 (13, N'pepper-chicken-pizza'), (14, N'garlic-bread'), (15, N'pasta-alfredo'), (16, N'quinoa-bowl'),
 (17, N'chicken-bowl'), (18, N'greek-salad'), (19, N'cold-pressed-juice'), (20, N'chocolate-brownie'),
 (21, N'gulab-jamun'), (22, N'coconut-scoop'), (23, N'red-velvet'), (24, N'hakka-noodles'),
 (25, N'chilli-chicken'), (26, N'veg-fried-rice')) k (ItemID, ImageKey) ON k.ItemID = m.ItemID;

-- A delivered and rated order from yesterday, so the history is not empty.
DECLARE @yday DATETIME2(0) = DATEADD(DAY, -1, DATEADD(HOUR, 20, CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0))));
INSERT INTO MobileCodeSample_FD_Order (OrderNo, CustomerID, RestaurantID, ItemTotal, DeliveryFee, Taxes, ToPay, PaymentMode, Address, Instructions, RiderName, RiderPhone, PlacedAt)
VALUES (N'QB-10001', 1, 2, 250, 0, 13, 263, N'UPI', N'Flat 4B, Lotus Apartments, 12 Park Road, Anna Nagar, Chennai 600040', NULL, N'Karthik', N'9840011111', @yday);
INSERT INTO MobileCodeSample_FD_OrderItem (OrderID, ItemID, ItemName, Qty, Price) VALUES (1, 6, N'Masala Dosa', 2, 90), (1, 8, N'Idli (2) with Vada', 1, 70);
INSERT INTO MobileCodeSample_FD_Rating (OrderID, FoodRating, DeliveryRating, Remarks, RatedAt) VALUES (1, 5, 4, N'Hot and crispy.', DATEADD(MINUTE, 40, @yday));
GO

/* ---------- Helpers ---------- */
CREATE OR ALTER FUNCTION dbo.MobileCodeSample_FD_fn_Setting (@Key NVARCHAR(50), @Default INT)
RETURNS INT
AS
BEGIN
    RETURN ISNULL((SELECT TRY_CAST(SettingValue AS INT) FROM dbo.MobileCodeSample_FD_Setting WHERE SettingKey = @Key), @Default);
END;
GO

/* Money as text: 1234 -> Rs symbol + 1,234 (Indian grouping). */
CREATE OR ALTER FUNCTION dbo.MobileCodeSample_FD_fn_Money (@Amount INT)
RETURNS NVARCHAR(30)
AS
BEGIN
    RETURN NCHAR(8377) + FORMAT(@Amount, 'N0', 'en-IN');
END;
GO

/* Picture of a restaurant or menu item: ImageBaseUrl + key + '.jpg', or the stored picture as a data URL. */
CREATE OR ALTER FUNCTION dbo.MobileCodeSample_FD_fn_ImageUrl (@ImageKey NVARCHAR(60))
RETURNS NVARCHAR(MAX)
AS
BEGIN
    IF @ImageKey IS NULL RETURN NULL;
    DECLARE @Base NVARCHAR(200) = (SELECT NULLIF(LTRIM(RTRIM(SettingValue)), N'') FROM MobileCodeSample_FD_Setting WHERE SettingKey = N'ImageBaseUrl');
    IF @Base IS NOT NULL RETURN @Base + @ImageKey + N'.jpg';
    RETURN (SELECT N'data:' + ContentType + N';base64,' + ContentBase64 FROM MobileCodeSample_FD_Image WHERE ImageKey = @ImageKey);
END;
GO

/* Order stage from the seconds since it was placed: 0 placed, 1 accepted, 2 preparing, 3 on the way, 4 delivered. */
CREATE OR ALTER FUNCTION dbo.MobileCodeSample_FD_fn_Stage (@Elapsed INT, @StageSeconds INT)
RETURNS INT
AS
BEGIN
    RETURN CASE WHEN @Elapsed >= 5 * @StageSeconds THEN 4
                WHEN @Elapsed >= 3 * @StageSeconds THEN 3
                WHEN @Elapsed >= 2 * @StageSeconds THEN 2
                WHEN @Elapsed >= @StageSeconds THEN 1
                ELSE 0 END;
END;
GO

/* ---------- Sign in with OTP ---------- */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Otp_Send_sp
    @Mobile NVARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @m NVARCHAR(20) = REPLACE(REPLACE(LTRIM(RTRIM(ISNULL(@Mobile, N''))), N' ', N''), N'-', N'');
    IF LEFT(@m, 3) = N'+91' SET @m = SUBSTRING(@m, 4, 20);
    IF LEN(@m) <> 10 OR @m LIKE N'%[^0-9]%' OR LEFT(@m, 1) NOT IN (N'6', N'7', N'8', N'9')
    BEGIN SELECT 1 AS MsgCode, N'Enter a valid 10-digit mobile number.' AS MsgDesc, N'' AS Mobile, N'' AS DemoOtp; RETURN; END;

    IF (SELECT COUNT(*) FROM MobileCodeSample_FD_Otp WHERE Mobile = @m AND CreatedAt > DATEADD(MINUTE, -10, SYSDATETIME())) >= 5
    BEGIN SELECT 1 AS MsgCode, N'Too many OTP requests. Try again in 10 minutes.' AS MsgDesc, @m AS Mobile, N'' AS DemoOtp; RETURN; END;

    DECLARE @Code NCHAR(4) = RIGHT(N'000' + CAST(ABS(CHECKSUM(NEWID())) % 10000 AS NVARCHAR(4)), 4);
    DECLARE @Now DATETIME2(0) = SYSDATETIME();
    -- Older codes stop working when a new one is sent.
    UPDATE MobileCodeSample_FD_Otp SET UsedAt = @Now WHERE Mobile = @m AND UsedAt IS NULL;
    INSERT INTO MobileCodeSample_FD_Otp (Mobile, Code, CreatedAt, ExpiresAt)
    VALUES (@m, @Code, @Now, DATEADD(MINUTE, dbo.MobileCodeSample_FD_fn_Setting(N'OtpMinutes', 5), @Now));
    -- Demo: no SMS gateway, so the code is returned and shown in the app message.
    SELECT 0 AS MsgCode, N'OTP sent to ' + LEFT(@m, 2) + N'XXXXXX' + RIGHT(@m, 2) + N'. Demo OTP: ' + @Code AS MsgDesc, @m AS Mobile, CAST(@Code AS NVARCHAR(4)) AS DemoOtp;
END;
GO

CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Otp_Verify_sp
    @Mobile NVARCHAR(20),
    @Otp    NVARCHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @m NVARCHAR(20) = REPLACE(REPLACE(LTRIM(RTRIM(ISNULL(@Mobile, N''))), N' ', N''), N'-', N'');
    IF LEFT(@m, 3) = N'+91' SET @m = SUBSTRING(@m, 4, 20);
    DECLARE @OtpID INT, @Code NCHAR(4), @Expires DATETIME2(0), @Attempts INT;
    SELECT TOP (1) @OtpID = OtpID, @Code = Code, @Expires = ExpiresAt, @Attempts = Attempts
    FROM MobileCodeSample_FD_Otp WHERE Mobile = @m AND UsedAt IS NULL ORDER BY CreatedAt DESC, OtpID DESC;

    IF @OtpID IS NULL
    BEGIN SELECT 1 AS MsgCode, N'Request an OTP first.' AS MsgDesc, CAST(NULL AS INT) AS CustomerID, N'' AS CustomerName; RETURN; END;
    IF @Expires < SYSDATETIME()
    BEGIN SELECT 1 AS MsgCode, N'This OTP has expired. Tap Resend OTP.' AS MsgDesc, CAST(NULL AS INT) AS CustomerID, N'' AS CustomerName; RETURN; END;
    IF @Attempts >= 3
    BEGIN SELECT 1 AS MsgCode, N'Too many wrong attempts. Tap Resend OTP.' AS MsgDesc, CAST(NULL AS INT) AS CustomerID, N'' AS CustomerName; RETURN; END;
    IF ISNULL(LTRIM(RTRIM(@Otp)), N'') <> @Code
    BEGIN
        UPDATE MobileCodeSample_FD_Otp SET Attempts = Attempts + 1 WHERE OtpID = @OtpID;
        SELECT 1 AS MsgCode, N'Incorrect OTP. ' + CAST(2 - @Attempts AS NVARCHAR(2)) + N' attempt(s) left.' AS MsgDesc,
               CAST(NULL AS INT) AS CustomerID, N'' AS CustomerName;
        RETURN;
    END;

    UPDATE MobileCodeSample_FD_Otp SET UsedAt = SYSDATETIME() WHERE OtpID = @OtpID;
    IF NOT EXISTS (SELECT 1 FROM MobileCodeSample_FD_Customer WHERE Mobile = @m)
        INSERT INTO MobileCodeSample_FD_Customer (Mobile, CustomerName, Address) VALUES (@m, NULL, NULL);
    SELECT 0 AS MsgCode, N'Welcome' + ISNULL(N', ' + CustomerName, N'') + N'!' AS MsgDesc, CustomerID, ISNULL(CustomerName, N'Guest') AS CustomerName
    FROM MobileCodeSample_FD_Customer WHERE Mobile = @m;
END;
GO

/* ---------- Home ---------- */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Home_Get_sp
    @CustomerID INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @S INT = dbo.MobileCodeSample_FD_fn_Setting(N'DemoStageSeconds', 20);
    DECLARE @OrderID INT, @RestName NVARCHAR(100), @Stage INT, @Rated BIT;
    -- The latest order that is still on its way, or delivered but not yet rated.
    SELECT TOP (1) @OrderID = o.OrderID, @RestName = r.RestaurantName,
           @Stage = dbo.MobileCodeSample_FD_fn_Stage(DATEDIFF(SECOND, o.PlacedAt, SYSDATETIME()), @S),
           @Rated = CASE WHEN rt.OrderID IS NULL THEN 0 ELSE 1 END
    FROM MobileCodeSample_FD_Order o
    JOIN MobileCodeSample_FD_Restaurant r ON r.RestaurantID = o.RestaurantID
    LEFT JOIN MobileCodeSample_FD_Rating rt ON rt.OrderID = o.OrderID
    WHERE o.CustomerID = @CustomerID
      AND (dbo.MobileCodeSample_FD_fn_Stage(DATEDIFF(SECOND, o.PlacedAt, SYSDATETIME()), @S) < 4 OR rt.OrderID IS NULL)
    ORDER BY o.PlacedAt DESC;

    SELECT c.CustomerID,
           N'Hi ' + ISNULL(c.CustomerName, N'there') AS Greeting,
           ISNULL(c.Address, N'Add your delivery address at checkout') AS AddressText,
           ISNULL(@OrderID, 0) AS ActiveOrderID,
           CASE WHEN @OrderID IS NULL THEN N''
                WHEN @Stage < 4 THEN N'Your order from ' + @RestName + N' is ' +
                     CASE @Stage WHEN 0 THEN N'placed' WHEN 1 THEN N'accepted' WHEN 2 THEN N'being prepared' ELSE N'on the way' END + N'. Tap to track.'
                ELSE N'Your order from ' + @RestName + N' was delivered. Tap to rate it.' END AS ActiveOrderText,
           CAST(CASE WHEN @OrderID IS NULL THEN 0 ELSE 1 END AS BIT) AS ShowActiveOrder
    FROM MobileCodeSample_FD_Customer c WHERE c.CustomerID = @CustomerID;
END;
GO

CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Restaurant_List_sp
    @Search NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @q NVARCHAR(100) = NULLIF(LTRIM(RTRIM(@Search)), N'');
    SELECT r.RestaurantID, r.RestaurantName,
           r.Cuisine + N' - ' + r.Area AS SubTitle,
           NCHAR(9733) + N' ' + CAST(r.Rating AS NVARCHAR(4)) + N' (' +
             CASE WHEN r.RatingCount >= 1000 THEN CAST(CAST(r.RatingCount / 100 / 10.0 AS DECIMAL(4,1)) AS NVARCHAR(8)) + N'k' ELSE CAST(r.RatingCount AS NVARCHAR(8)) END +
             N')  ' + CAST(r.DeliveryMinutes AS NVARCHAR(4)) + N'-' + CAST(r.DeliveryMinutes + 5 AS NVARCHAR(4)) + N' min  ' +
             dbo.MobileCodeSample_FD_fn_Money(r.CostForTwo) + N' for two' AS InfoText,
           CASE WHEN r.IsOpen = 0 THEN ISNULL(r.OpensText, N'Closed') ELSE ISNULL(r.OfferText, N'') END AS OfferText,
           dbo.MobileCodeSample_FD_fn_ImageUrl(r.ImageKey) AS ImageUrl
    FROM MobileCodeSample_FD_Restaurant r
    WHERE @q IS NULL OR r.RestaurantName LIKE N'%' + @q + N'%' OR r.Cuisine LIKE N'%' + @q + N'%'
       OR EXISTS (SELECT 1 FROM MobileCodeSample_FD_MenuItem m WHERE m.RestaurantID = r.RestaurantID AND m.ItemName LIKE N'%' + @q + N'%')
    ORDER BY r.IsOpen DESC, r.Rating DESC, r.RestaurantName;
END;
GO

/* ---------- Menu and cart ---------- */
/* Restaurant header and the customer's cart summary (for the View cart bar). */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Restaurant_Get_sp
    @RestaurantID INT,
    @CustomerID   INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Count INT, @Total INT, @CartRest NVARCHAR(100);
    SELECT @Count = SUM(c.Qty), @Total = SUM(c.Qty * m.Price), @CartRest = MAX(r.RestaurantName)
    FROM MobileCodeSample_FD_Cart c
    JOIN MobileCodeSample_FD_MenuItem m ON m.ItemID = c.ItemID
    JOIN MobileCodeSample_FD_Restaurant r ON r.RestaurantID = m.RestaurantID
    WHERE c.CustomerID = @CustomerID;

    SELECT r.RestaurantID, r.RestaurantName, r.Cuisine, r.Area,
           NCHAR(9733) + N' ' + CAST(r.Rating AS NVARCHAR(4)) + N'  -  ' + CAST(r.DeliveryMinutes AS NVARCHAR(4)) + N'-' +
             CAST(r.DeliveryMinutes + 5 AS NVARCHAR(4)) + N' min  -  ' + dbo.MobileCodeSample_FD_fn_Money(r.CostForTwo) + N' for two' AS InfoText,
           CASE WHEN r.IsOpen = 0 THEN N'Closed now. ' + ISNULL(r.OpensText, N'')
                ELSE ISNULL(r.OfferText, N'Tap an item to add it to your cart') END AS OfferText,
           CAST(r.IsOpen AS BIT) AS IsOpen,
           ISNULL(@Count, 0) AS CartCount,
           CASE WHEN ISNULL(@Count, 0) = 0 THEN N''
                ELSE CAST(@Count AS NVARCHAR(4)) + CASE WHEN @Count = 1 THEN N' item' ELSE N' items' END + N'  |  ' +
                     dbo.MobileCodeSample_FD_fn_Money(@Total) + N'   View cart' END AS CartText,
           CAST(CASE WHEN ISNULL(@Count, 0) > 0 THEN 1 ELSE 0 END AS BIT) AS ShowCartBar,
           dbo.MobileCodeSample_FD_fn_ImageUrl(r.ImageKey) AS ImageUrl
    FROM MobileCodeSample_FD_Restaurant r WHERE r.RestaurantID = @RestaurantID;
END;
GO

CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Menu_List_sp
    @RestaurantID INT,
    @CustomerID   INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT m.ItemID, m.ItemName,
           dbo.MobileCodeSample_FD_fn_Money(m.Price) + N'  -  ' + m.Category +
             CASE WHEN m.IsBestseller = 1 THEN N'  -  Bestseller' ELSE N'' END AS SubTitle,
           m.Description,
           CASE WHEN m.IsAvailable = 0 THEN N'Sold out' WHEN m.IsVeg = 1 THEN N'Veg' ELSE N'Non-veg' END AS VegText,
           CASE WHEN m.IsAvailable = 0 THEN N'' WHEN c.Qty IS NULL THEN N'ADD +' ELSE N'In cart: ' + CAST(c.Qty AS NVARCHAR(4)) END AS ActionText,
           dbo.MobileCodeSample_FD_fn_ImageUrl(m.ImageKey) AS ImageUrl
    FROM MobileCodeSample_FD_MenuItem m
    LEFT JOIN MobileCodeSample_FD_Cart c ON c.ItemID = m.ItemID AND c.CustomerID = @CustomerID
    WHERE m.RestaurantID = @RestaurantID
    ORDER BY m.SortNo, m.ItemName;
END;
GO

CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Cart_Add_sp
    @CustomerID INT,
    @ItemID     INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Rest INT, @Name NVARCHAR(100), @Avail BIT, @Open BIT, @Qty INT, @Note NVARCHAR(200) = N'';
    SELECT @Rest = m.RestaurantID, @Name = m.ItemName, @Avail = m.IsAvailable, @Open = r.IsOpen
    FROM MobileCodeSample_FD_MenuItem m JOIN MobileCodeSample_FD_Restaurant r ON r.RestaurantID = m.RestaurantID
    WHERE m.ItemID = @ItemID;

    IF NOT EXISTS (SELECT 1 FROM MobileCodeSample_FD_Customer WHERE CustomerID = @CustomerID)
    BEGIN SELECT 1 AS MsgCode, N'Please sign in again.' AS MsgDesc; RETURN; END;
    IF @Rest IS NULL
    BEGIN SELECT 1 AS MsgCode, N'This item is no longer on the menu.' AS MsgDesc; RETURN; END;
    IF @Open = 0
    BEGIN SELECT 1 AS MsgCode, N'This restaurant is closed now. Try another one.' AS MsgDesc; RETURN; END;
    IF @Avail = 0
    BEGIN SELECT 1 AS MsgCode, @Name + N' is sold out.' AS MsgDesc; RETURN; END;

    BEGIN TRANSACTION;
    -- One restaurant per cart: items from another restaurant are removed.
    IF EXISTS (SELECT 1 FROM MobileCodeSample_FD_Cart c JOIN MobileCodeSample_FD_MenuItem m ON m.ItemID = c.ItemID
               WHERE c.CustomerID = @CustomerID AND m.RestaurantID <> @Rest)
    BEGIN
        DELETE FROM MobileCodeSample_FD_Cart WHERE CustomerID = @CustomerID;
        SET @Note = N' Your earlier cart from another restaurant was cleared.';
    END;
    SELECT @Qty = Qty FROM MobileCodeSample_FD_Cart WHERE CustomerID = @CustomerID AND ItemID = @ItemID;
    IF @Qty >= 10
    BEGIN ROLLBACK TRANSACTION; SELECT 1 AS MsgCode, N'You can add up to 10 of ' + @Name + N'.' AS MsgDesc; RETURN; END;
    IF @Qty IS NULL INSERT INTO MobileCodeSample_FD_Cart (CustomerID, ItemID, Qty) VALUES (@CustomerID, @ItemID, 1);
    ELSE UPDATE MobileCodeSample_FD_Cart SET Qty = Qty + 1 WHERE CustomerID = @CustomerID AND ItemID = @ItemID;
    COMMIT TRANSACTION;
    SELECT 0 AS MsgCode, N'Added ' + @Name + N' (' + CAST(ISNULL(@Qty, 0) + 1 AS NVARCHAR(4)) + N' in cart).' + @Note AS MsgDesc;
END;
GO

CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Cart_Remove_sp
    @CustomerID INT,
    @ItemID     INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Qty INT, @Name NVARCHAR(100);
    SELECT @Qty = c.Qty, @Name = m.ItemName FROM MobileCodeSample_FD_Cart c JOIN MobileCodeSample_FD_MenuItem m ON m.ItemID = c.ItemID
    WHERE c.CustomerID = @CustomerID AND c.ItemID = @ItemID;
    IF @Qty IS NULL
    BEGIN SELECT 1 AS MsgCode, N'This item is not in your cart.' AS MsgDesc; RETURN; END;
    IF @Qty = 1 DELETE FROM MobileCodeSample_FD_Cart WHERE CustomerID = @CustomerID AND ItemID = @ItemID;
    ELSE UPDATE MobileCodeSample_FD_Cart SET Qty = Qty - 1 WHERE CustomerID = @CustomerID AND ItemID = @ItemID;
    SELECT 0 AS MsgCode, CASE WHEN @Qty = 1 THEN N'Removed ' + @Name + N' from your cart.'
                              ELSE N'Removed one ' + @Name + N' (' + CAST(@Qty - 1 AS NVARCHAR(4)) + N' left).' END AS MsgDesc;
END;
GO

CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Cart_Get_sp
    @CustomerID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT m.ItemID, m.ItemName,
           dbo.MobileCodeSample_FD_fn_Money(m.Price) + N' x ' + CAST(c.Qty AS NVARCHAR(4)) AS SubTitle,
           dbo.MobileCodeSample_FD_fn_Money(m.Price * c.Qty) AS AmountText,
           CASE WHEN m.IsVeg = 1 THEN N'Veg' ELSE N'Non-veg' END AS VegText,
           dbo.MobileCodeSample_FD_fn_ImageUrl(m.ImageKey) AS ImageUrl
    FROM MobileCodeSample_FD_Cart c JOIN MobileCodeSample_FD_MenuItem m ON m.ItemID = c.ItemID
    WHERE c.CustomerID = @CustomerID
    ORDER BY c.AddedAt, m.SortNo;
END;
GO

/* Bill: item total, delivery fee (free when the restaurant offers free delivery), taxes and the amount to pay. */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Cart_Summary_sp
    @CustomerID INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Count INT, @Total INT, @RestID INT;
    SELECT @Count = SUM(c.Qty), @Total = SUM(c.Qty * m.Price), @RestID = MAX(m.RestaurantID)
    FROM MobileCodeSample_FD_Cart c JOIN MobileCodeSample_FD_MenuItem m ON m.ItemID = c.ItemID WHERE c.CustomerID = @CustomerID;
    SET @Count = ISNULL(@Count, 0); SET @Total = ISNULL(@Total, 0);
    DECLARE @Fee INT = CASE WHEN @Count = 0 OR EXISTS (SELECT 1 FROM MobileCodeSample_FD_Restaurant WHERE RestaurantID = @RestID AND OfferText = N'Free delivery') THEN 0
                            ELSE dbo.MobileCodeSample_FD_fn_Setting(N'DeliveryFee', 30) END;
    DECLARE @Tax INT = CAST(ROUND(@Total * dbo.MobileCodeSample_FD_fn_Setting(N'TaxPercent', 5) / 100.0, 0) AS INT);
    SELECT ISNULL((SELECT RestaurantName FROM MobileCodeSample_FD_Restaurant WHERE RestaurantID = @RestID), N'Your cart is empty') AS RestaurantName,
           @Count AS ItemCount,
           dbo.MobileCodeSample_FD_fn_Money(@Total) AS ItemTotalText,
           CASE WHEN @Fee = 0 AND @Count > 0 THEN N'FREE' ELSE dbo.MobileCodeSample_FD_fn_Money(@Fee) END AS DeliveryFeeText,
           dbo.MobileCodeSample_FD_fn_Money(@Tax) AS TaxText,
           dbo.MobileCodeSample_FD_fn_Money(@Total + @Fee + @Tax) AS ToPayText,
           N'Place order  -  ' + dbo.MobileCodeSample_FD_fn_Money(@Total + @Fee + @Tax) AS PlaceText,
           ISNULL((SELECT Address FROM MobileCodeSample_FD_Customer WHERE CustomerID = @CustomerID), N'') AS Address,
           CAST(CASE WHEN @Count > 0 THEN 1 ELSE 0 END AS BIT) AS ShowPlace,
           CAST(CASE WHEN @Count = 0 THEN 1 ELSE 0 END AS BIT) AS ShowEmpty;
END;
GO

/* ---------- Orders ---------- */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Order_Place_sp
    @CustomerID   INT,
    @Address      NVARCHAR(300),
    @PaymentMode  NVARCHAR(10),
    @Instructions NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Count INT, @Total INT, @RestID INT, @Open BIT;
    SELECT @Count = SUM(c.Qty), @Total = SUM(c.Qty * m.Price), @RestID = MAX(m.RestaurantID)
    FROM MobileCodeSample_FD_Cart c JOIN MobileCodeSample_FD_MenuItem m ON m.ItemID = c.ItemID WHERE c.CustomerID = @CustomerID;
    SELECT @Open = IsOpen FROM MobileCodeSample_FD_Restaurant WHERE RestaurantID = @RestID;
    DECLARE @Addr NVARCHAR(300) = LTRIM(RTRIM(ISNULL(@Address, N'')));
    DECLARE @Pay NVARCHAR(10) = UPPER(LTRIM(RTRIM(ISNULL(@PaymentMode, N''))));

    IF ISNULL(@Count, 0) = 0
    BEGIN SELECT 1 AS MsgCode, N'Your cart is empty.' AS MsgDesc, CAST(NULL AS INT) AS OrderID, N'' AS OrderNo; RETURN; END;
    IF @Open = 0
    BEGIN SELECT 1 AS MsgCode, N'The restaurant has just closed. Try another one.' AS MsgDesc, CAST(NULL AS INT) AS OrderID, N'' AS OrderNo; RETURN; END;
    IF LEN(@Addr) < 10
    BEGIN SELECT 1 AS MsgCode, N'Enter the full delivery address.' AS MsgDesc, CAST(NULL AS INT) AS OrderID, N'' AS OrderNo; RETURN; END;
    IF @Pay NOT IN (N'COD', N'UPI')
    BEGIN SELECT 1 AS MsgCode, N'Choose how you will pay.' AS MsgDesc, CAST(NULL AS INT) AS OrderID, N'' AS OrderNo; RETURN; END;

    DECLARE @Fee INT = CASE WHEN EXISTS (SELECT 1 FROM MobileCodeSample_FD_Restaurant WHERE RestaurantID = @RestID AND OfferText = N'Free delivery') THEN 0
                            ELSE dbo.MobileCodeSample_FD_fn_Setting(N'DeliveryFee', 30) END;
    DECLARE @Tax INT = CAST(ROUND(@Total * dbo.MobileCodeSample_FD_fn_Setting(N'TaxPercent', 5) / 100.0, 0) AS INT);
    DECLARE @Riders TABLE (n INT, RiderName NVARCHAR(60), RiderPhone NVARCHAR(15));
    INSERT INTO @Riders VALUES (0, N'Karthik', N'9840011111'), (1, N'Suresh', N'9840022222'), (2, N'Anbu', N'9840033333');
    DECLARE @OrderID INT, @OrderNo NVARCHAR(20);

    BEGIN TRANSACTION;
    INSERT INTO MobileCodeSample_FD_Order (OrderNo, CustomerID, RestaurantID, ItemTotal, DeliveryFee, Taxes, ToPay, PaymentMode, Address, Instructions, RiderName, RiderPhone, PlacedAt)
    SELECT N'QB-' + CAST(10001 + ISNULL((SELECT MAX(OrderID) FROM MobileCodeSample_FD_Order WITH (UPDLOCK, HOLDLOCK)), 0) AS NVARCHAR(10)),
           @CustomerID, @RestID, @Total, @Fee, @Tax, @Total + @Fee + @Tax, @Pay, @Addr, NULLIF(LTRIM(RTRIM(@Instructions)), N''),
           RiderName, RiderPhone, SYSDATETIME()
    FROM @Riders WHERE n = (SELECT COUNT(*) FROM MobileCodeSample_FD_Order) % 3;
    SET @OrderID = SCOPE_IDENTITY();
    INSERT INTO MobileCodeSample_FD_OrderItem (OrderID, ItemID, ItemName, Qty, Price)
    SELECT @OrderID, m.ItemID, m.ItemName, c.Qty, m.Price
    FROM MobileCodeSample_FD_Cart c JOIN MobileCodeSample_FD_MenuItem m ON m.ItemID = c.ItemID WHERE c.CustomerID = @CustomerID;
    DELETE FROM MobileCodeSample_FD_Cart WHERE CustomerID = @CustomerID;
    -- Keep the address for next time.
    UPDATE MobileCodeSample_FD_Customer SET Address = @Addr WHERE CustomerID = @CustomerID;
    COMMIT TRANSACTION;

    SELECT @OrderNo = OrderNo FROM MobileCodeSample_FD_Order WHERE OrderID = @OrderID;
    SELECT 0 AS MsgCode, N'Order ' + @OrderNo + N' placed. ' + dbo.MobileCodeSample_FD_fn_Money(@Total + @Fee + @Tax) +
           CASE WHEN @Pay = N'COD' THEN N' to pay on delivery.' ELSE N' paid by UPI (demo).' END AS MsgDesc,
           @OrderID AS OrderID, @OrderNo AS OrderNo;
END;
GO

/* Live status for the tracking screen (read only: the stage comes from the time since the order was placed). */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Order_Track_sp
    @OrderID    INT,
    @CustomerID INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @S INT = dbo.MobileCodeSample_FD_fn_Setting(N'DemoStageSeconds', 20);
    SELECT o.OrderID, o.OrderNo, r.RestaurantName, o.RiderName, o.RiderPhone,
           x.Stage,
           CASE x.Stage WHEN 0 THEN N'Order placed' WHEN 1 THEN N'Order accepted' WHEN 2 THEN N'Preparing your food'
                        WHEN 3 THEN N'On the way' ELSE N'Delivered' END AS StatusText,
           CASE x.Stage WHEN 0 THEN N'Waiting for ' + r.RestaurantName + N' to accept your order.'
                        WHEN 1 THEN r.RestaurantName + N' has accepted your order.'
                        WHEN 2 THEN r.RestaurantName + N' is preparing your food. ' + o.RiderName + N' will pick it up soon.'
                        WHEN 3 THEN o.RiderName + N' has picked up your order and is on the way.'
                        ELSE N'Delivered at ' + FORMAT(DATEADD(SECOND, 5 * @S, o.PlacedAt), 'hh:mm tt') + N'. Enjoy your meal!' END AS DetailText,
           CASE WHEN x.Stage = 4 THEN N'Delivered'
                ELSE N'Arriving in ' + CAST(CASE WHEN x.EtaMin < 1 THEN 1 ELSE x.EtaMin END AS NVARCHAR(4)) + N' min' END AS EtaText,
           CASE WHEN x.Stage < 3 THEN 0 WHEN x.Stage = 4 THEN 100
                ELSE (x.Elapsed - 3 * @S) * 100 / (2 * @S) END AS Progress,
           r.RouteNo,
           r.RestaurantName AS StartLabel,
           N'Home' AS HomeLabel,
           o.RiderName + N' (rider)' AS RiderLabel,
           CAST(CASE WHEN x.Stage >= 3 THEN 1 ELSE 0 END AS BIT) AS ShowRider,
           CAST(CASE WHEN x.Stage = 4 AND rt.OrderID IS NULL THEN 1 ELSE 0 END AS BIT) AS ShowRate,
           CASE WHEN rt.OrderID IS NULL THEN N'' ELSE N'You rated this order ' + CAST(rt.FoodRating AS NVARCHAR(1)) + N'/5 for food and ' +
                CAST(rt.DeliveryRating AS NVARCHAR(1)) + N'/5 for delivery. Thank you!' END AS RatedText,
           CAST(CASE WHEN rt.OrderID IS NULL THEN 0 ELSE 1 END AS BIT) AS ShowRated,
           STUFF((SELECT N', ' + CAST(i.Qty AS NVARCHAR(4)) + N' x ' + i.ItemName FROM MobileCodeSample_FD_OrderItem i WHERE i.OrderID = o.OrderID
                  ORDER BY i.ItemName FOR XML PATH(''), TYPE).value('.', 'NVARCHAR(MAX)'), 1, 2, N'') AS ItemsText,
           dbo.MobileCodeSample_FD_fn_Money(o.ToPay) + CASE WHEN o.PaymentMode = N'COD' THEN N' - Cash on delivery' ELSE N' - Paid by UPI' END AS PaymentText,
           o.Address
    FROM MobileCodeSample_FD_Order o
    JOIN MobileCodeSample_FD_Restaurant r ON r.RestaurantID = o.RestaurantID
    LEFT JOIN MobileCodeSample_FD_Rating rt ON rt.OrderID = o.OrderID
    CROSS APPLY (SELECT DATEDIFF(SECOND, o.PlacedAt, SYSDATETIME()) AS Elapsed) e
    CROSS APPLY (SELECT e.Elapsed,
                        dbo.MobileCodeSample_FD_fn_Stage(e.Elapsed, @S) AS Stage,
                        CEILING(r.DeliveryMinutes * (5.0 * @S - e.Elapsed) / (5.0 * @S)) AS EtaMin) x
    WHERE o.OrderID = @OrderID AND o.CustomerID = @CustomerID;
END;
GO

/* The steps reached so far, for the Workflow / Timeline component. */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Order_Steps_sp
    @OrderID INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @S INT = dbo.MobileCodeSample_FD_fn_Setting(N'DemoStageSeconds', 20);
    DECLARE @Placed DATETIME2(0), @Rest NVARCHAR(100), @Rider NVARCHAR(60);
    SELECT @Placed = o.PlacedAt, @Rest = r.RestaurantName, @Rider = o.RiderName
    FROM MobileCodeSample_FD_Order o JOIN MobileCodeSample_FD_Restaurant r ON r.RestaurantID = o.RestaurantID WHERE o.OrderID = @OrderID;
    DECLARE @Stage INT = dbo.MobileCodeSample_FD_fn_Stage(DATEDIFF(SECOND, @Placed, SYSDATETIME()), @S);
    SELECT s.StepNo, s.StepName, s.StepText, FORMAT(DATEADD(SECOND, s.AtSeconds, @Placed), 'hh:mm tt') AS StepTime
    FROM (VALUES (1, N'Order placed', N'We have sent your order to ' + @Rest + N'.', 0, 0),
                 (2, N'Order accepted', @Rest + N' accepted your order.', 1, @S),
                 (3, N'Preparing', N'Your food is being prepared.', 2, 2 * @S),
                 (4, N'Picked up', @Rider + N' picked up your order.', 3, 3 * @S),
                 (5, N'Delivered', N'Enjoy your meal!', 4, 5 * @S)) s (StepNo, StepName, StepText, Stage, AtSeconds)
    WHERE @Placed IS NOT NULL AND s.Stage <= @Stage
    ORDER BY s.StepNo DESC;
END;
GO

CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_FD_Order_Rate_sp
    @OrderID        INT,
    @CustomerID     INT,
    @FoodRating     INT,
    @DeliveryRating INT,
    @Remarks        NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @S INT = dbo.MobileCodeSample_FD_fn_Setting(N'DemoStageSeconds', 20);
    DECLARE @Placed DATETIME2(0);
    SELECT @Placed = PlacedAt FROM MobileCodeSample_FD_Order WHERE OrderID = @OrderID AND CustomerID = @CustomerID;
    IF @Placed IS NULL
    BEGIN SELECT 1 AS MsgCode, N'Order not found.' AS MsgDesc; RETURN; END;
    IF dbo.MobileCodeSample_FD_fn_Stage(DATEDIFF(SECOND, @Placed, SYSDATETIME()), @S) < 4
    BEGIN SELECT 1 AS MsgCode, N'You can rate the order after it is delivered.' AS MsgDesc; RETURN; END;
    IF EXISTS (SELECT 1 FROM MobileCodeSample_FD_Rating WHERE OrderID = @OrderID)
    BEGIN SELECT 1 AS MsgCode, N'You have already rated this order.' AS MsgDesc; RETURN; END;
    IF ISNULL(@FoodRating, 0) NOT BETWEEN 1 AND 5
    BEGIN SELECT 1 AS MsgCode, N'Rate the food from 1 to 5 stars.' AS MsgDesc; RETURN; END;
    IF ISNULL(@DeliveryRating, 0) NOT BETWEEN 1 AND 5
    BEGIN SELECT 1 AS MsgCode, N'Rate the delivery from 1 to 5 stars.' AS MsgDesc; RETURN; END;
    INSERT INTO MobileCodeSample_FD_Rating (OrderID, FoodRating, DeliveryRating, Remarks, RatedAt)
    VALUES (@OrderID, @FoodRating, @DeliveryRating, NULLIF(LTRIM(RTRIM(@Remarks)), N''), SYSDATETIME());
    SELECT 0 AS MsgCode, N'Thank you for rating your order!' AS MsgDesc;
END;
GO

PRINT 'QuickBite food order demo objects created. Sample customer mobile: 9876543210.';
