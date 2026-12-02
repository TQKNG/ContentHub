-- Composite uniqueness that Directus cannot declare itself (Azure SQL).
-- The owner reviews and runs this once, after the tables exist. Running it again does nothing.
-- It only adds indexes. If it reports duplicate keys, existing rows already break a rule; fix them first.

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'posts_app_slug_unique' AND object_id = OBJECT_ID(N'[dbo].[posts]'))
  CREATE UNIQUE INDEX [posts_app_slug_unique] ON [dbo].[posts] ([app], [slug]);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'projects_app_slug_unique' AND object_id = OBJECT_ID(N'[dbo].[projects]'))
  CREATE UNIQUE INDEX [projects_app_slug_unique] ON [dbo].[projects] ([app], [slug]);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'publications_item_platform_unique' AND object_id = OBJECT_ID(N'[dbo].[publications]'))
  CREATE UNIQUE INDEX [publications_item_platform_unique] ON [dbo].[publications] ([content_collection], [content_item], [platform]);
