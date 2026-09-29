-- Remove legacy provider-specific database defaults without rewriting historical rows.
-- Provider attribution must be supplied explicitly by application creation paths.

DECLARE @sql NVARCHAR(MAX) = N'';

SELECT @sql = @sql + N'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(dc.parent_object_id)) + N'.' + QUOTENAME(OBJECT_NAME(dc.parent_object_id)) + N' DROP CONSTRAINT ' + QUOTENAME(dc.name) + N';' + CHAR(10)
FROM sys.default_constraints dc
JOIN sys.columns c
  ON c.object_id = dc.parent_object_id
 AND c.column_id = dc.parent_column_id
WHERE (OBJECT_NAME(dc.parent_object_id) = N'VerifierProfile' AND c.name = N'payoutProvider')
   OR (OBJECT_NAME(dc.parent_object_id) = N'PlanVersion' AND c.name = N'provider')
   OR (OBJECT_NAME(dc.parent_object_id) = N'PaymentCapabilityApproval' AND c.name = N'provider')
   OR (OBJECT_NAME(dc.parent_object_id) = N'PaymentCustomer' AND c.name = N'provider')
   OR (OBJECT_NAME(dc.parent_object_id) = N'PaymentRecord' AND c.name = N'provider')
   OR (OBJECT_NAME(dc.parent_object_id) = N'RefundRecord' AND c.name = N'provider')
   OR (OBJECT_NAME(dc.parent_object_id) = N'VerificationRefundRequest' AND c.name = N'provider')
   OR (OBJECT_NAME(dc.parent_object_id) = N'DisputeRecord' AND c.name = N'provider')
   OR (OBJECT_NAME(dc.parent_object_id) = N'SubscriptionRecord' AND c.name = N'provider')
   OR (OBJECT_NAME(dc.parent_object_id) = N'VerifierPayout' AND c.name = N'provider');

IF LEN(@sql) > 0
BEGIN
  EXEC sp_executesql @sql;
END;
