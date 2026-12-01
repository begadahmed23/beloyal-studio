ALTER TYPE "CafeTheme" ADD VALUE IF NOT EXISTS 'BLACK_GOLD';
ALTER TABLE "Cafe" ADD COLUMN IF NOT EXISTS "walletNotificationSettings" JSONB;

-- Replace preset colors while preserving independently configured brand palettes.
UPDATE "Cafe"
SET "primaryColor" = '#20201E', "secondaryColor" = '#77756E', "backgroundColor" = '#FFFEFA', "updatedAt" = NOW()
WHERE "theme" = 'ORGANIC' AND (
  (lower("primaryColor"), lower("secondaryColor"), lower("backgroundColor")) IN
  (('#758b64', '#556849', '#edf0e5'), ('#426453', '#819788', '#eef1e9'))
);
UPDATE "Cafe"
SET "dashboardPrimaryColor" = NULL, "dashboardSecondaryColor" = NULL, "dashboardBackgroundColor" = NULL
WHERE COALESCE("dashboardTheme", "theme") = 'ORGANIC'
  AND (lower("dashboardPrimaryColor"), lower("dashboardSecondaryColor"), lower("dashboardBackgroundColor"))
    IN (('#395447', '#2b4237', '#e4e7db'), ('#758b64', '#556849', '#edf0e5'), ('#426453', '#819788', '#eef1e9'));

UPDATE "Cafe"
SET "dashboardTheme" = CASE WHEN "businessType" = 'PHARMACY' THEN NULL ELSE 'MODERN_MINIMAL'::"CafeTheme" END,
    "dashboardPaletteOverride" = CASE
      WHEN "businessType" = 'PHARMACY' AND "dashboardPaletteOverride" IS NULL THEN '{"theme":"PHARMACY_PURPLE"}'::jsonb
      ELSE "dashboardPaletteOverride" END,
    "updatedAt" = NOW()
WHERE "dashboardTheme" = 'ORGANIC' OR ("dashboardTheme" IS NULL AND "theme" = 'ORGANIC');

UPDATE "Cafe" SET "theme" = 'MODERN_MINIMAL', "updatedAt" = NOW() WHERE "theme" = 'ORGANIC';
-- Keep the unused enum label in Postgres for rolling deployment compatibility.
