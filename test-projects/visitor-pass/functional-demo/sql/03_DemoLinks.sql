/* Run after 01 and 02. Demo only: link retrieval is restricted to Security user. */
CREATE OR ALTER PROCEDURE MobileCode_Visitor_DemoLinks_sp @PassID INT,@UserCode NVARCHAR(50)
AS BEGIN SET NOCOUNT ON;
SELECT 0 MsgCode,CONVERT(VARCHAR(36),p.NavigationToken) NavigationToken,
CONVERT(VARCHAR(36),p.FeedbackToken) FeedbackToken,
CONVERT(BIT,CASE WHEN p.StatusCode='GATE_IN' AND p.NavigationExpiresOn>SYSDATETIME() THEN 1 ELSE 0 END) NavActive,
CONVERT(BIT,CASE WHEN p.StatusCode='GATE_OUT' AND p.FeedbackExpiresOn>SYSDATETIME() THEN 1 ELSE 0 END) FeedbackActive
FROM MobileCode_VisitorPass p WHERE p.PassID=@PassID AND EXISTS(SELECT 1 FROM MobileCode_VisitorUser u WHERE u.UserCode=@UserCode AND u.UserRole='SECURITY' AND u.IsActive=1);
END;
GO
