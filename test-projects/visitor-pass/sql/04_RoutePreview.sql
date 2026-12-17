/* Increment 86: staff-only route preview, no visitor token exposure. */
CREATE OR ALTER PROCEDURE MobileCode_Visitor_RoutePreview_sp
 @GateID INT, @LocationID INT
AS BEGIN
 SET NOCOUNT ON;
 SELECT r.RoutePoints,r.Instructions,g.GateName,l.LocationName,m.ImageUrl
 FROM MobileCode_VisitorRoute r
 JOIN MobileCode_VisitorGate g ON g.GateID=r.GateID AND g.IsActive=1
 JOIN MobileCode_VisitorLocation l ON l.LocationID=r.LocationID AND l.IsActive=1 AND l.MapID=g.MapID
 JOIN MobileCode_VisitorFactoryMap m ON m.MapID=g.MapID
 WHERE r.GateID=@GateID AND r.LocationID=@LocationID AND r.IsActive=1;
END;
GO
