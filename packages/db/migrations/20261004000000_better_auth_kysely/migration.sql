BEGIN TRY
BEGIN TRAN;

-- Better Auth owns authentication users, OAuth accounts, opaque sessions, and
-- OAuth state. The application Identity remains the domain/persona record and
-- is linked explicitly to the Better Auth user.
IF COL_LENGTH(N'dbo.Identity', N'authUserId') IS NULL
BEGIN
  ALTER TABLE [dbo].[Identity] ADD [authUserId] NVARCHAR(1000) NULL;
END;

IF NOT EXISTS (
  SELECT 1
  FROM sys.indexes
  WHERE name = N'Identity_authUserId_key'
    AND object_id = OBJECT_ID(N'dbo.Identity')
)
BEGIN
  EXEC sp_executesql N'
    CREATE UNIQUE NONCLUSTERED INDEX [Identity_authUserId_key]
      ON [dbo].[Identity]([authUserId])
      WHERE [authUserId] IS NOT NULL;';
END;

IF OBJECT_ID(N'dbo.AuthUser', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[AuthUser] (
    [id] NVARCHAR(1000) NOT NULL,
    [createdAt] DATETIME2 NOT NULL,
    [updatedAt] DATETIME2 NOT NULL,
    [email] NVARCHAR(320) NOT NULL,
    [emailVerified] BIT NOT NULL CONSTRAINT [AuthUser_emailVerified_df] DEFAULT 0,
    [name] NVARCHAR(255) NOT NULL,
    [image] NVARCHAR(1200),
    CONSTRAINT [AuthUser_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [AuthUser_email_key] UNIQUE NONCLUSTERED ([email])
  );
END;

IF OBJECT_ID(N'dbo.AuthSession', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[AuthSession] (
    [id] NVARCHAR(1000) NOT NULL,
    [createdAt] DATETIME2 NOT NULL,
    [updatedAt] DATETIME2 NOT NULL,
    [userId] NVARCHAR(1000) NOT NULL,
    [expiresAt] DATETIME2 NOT NULL,
    [token] NVARCHAR(1000) NOT NULL,
    [ipAddress] NVARCHAR(128),
    [userAgent] NVARCHAR(2000),
    CONSTRAINT [AuthSession_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [AuthSession_token_key] UNIQUE NONCLUSTERED ([token]),
    CONSTRAINT [AuthSession_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[AuthUser]([id]) ON DELETE CASCADE
  );
END;

IF OBJECT_ID(N'dbo.AuthAccount', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[AuthAccount] (
    [id] NVARCHAR(1000) NOT NULL,
    [createdAt] DATETIME2 NOT NULL,
    [updatedAt] DATETIME2 NOT NULL,
    [providerId] NVARCHAR(100) NOT NULL,
    [accountId] NVARCHAR(1000) NOT NULL,
    [userId] NVARCHAR(1000) NOT NULL,
    [accessToken] NVARCHAR(max),
    [refreshToken] NVARCHAR(max),
    [idToken] NVARCHAR(max),
    [accessTokenExpiresAt] DATETIME2,
    [refreshTokenExpiresAt] DATETIME2,
    [scope] NVARCHAR(2000),
    [password] NVARCHAR(max),
    CONSTRAINT [AuthAccount_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [AuthAccount_providerId_accountId_key] UNIQUE NONCLUSTERED ([providerId], [accountId]),
    CONSTRAINT [AuthAccount_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[AuthUser]([id]) ON DELETE CASCADE
  );
END;

IF OBJECT_ID(N'dbo.AuthVerification', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[AuthVerification] (
    [id] NVARCHAR(1000) NOT NULL,
    [createdAt] DATETIME2 NOT NULL,
    [updatedAt] DATETIME2 NOT NULL,
    [identifier] NVARCHAR(1000) NOT NULL,
    [value] NVARCHAR(max) NOT NULL,
    [expiresAt] DATETIME2 NOT NULL,
    CONSTRAINT [AuthVerification_pkey] PRIMARY KEY CLUSTERED ([id])
  );
END;

IF NOT EXISTS (
  SELECT 1
  FROM sys.foreign_keys
  WHERE name = N'Identity_authUserId_fkey'
    AND parent_object_id = OBJECT_ID(N'dbo.Identity')
)
BEGIN
  EXEC sp_executesql N'
    ALTER TABLE [dbo].[Identity]
      ADD CONSTRAINT [Identity_authUserId_fkey]
      FOREIGN KEY ([authUserId]) REFERENCES [dbo].[AuthUser]([id]);';
END;

COMMIT;
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK;
  THROW;
END CATCH;
