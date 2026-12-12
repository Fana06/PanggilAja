BEGIN;

DO $$
DECLARE
  core_category_id UUID;
  unique_suffix TEXT := replace(gen_random_uuid()::TEXT, '-', '');
BEGIN
  INSERT INTO "service_categories" ("id", "name", "slug", "icon", "createdAt", "updatedAt")
  VALUES (
    gen_random_uuid(),
    'Kebersihan PanggilAja ' || unique_suffix,
    'panggilaja-kebersihan-' || unique_suffix,
    '✦',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
  )
  RETURNING "id" INTO core_category_id;

  UPDATE "services"
  SET "isActive" = FALSE,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "isActive" = TRUE
    AND lower("title") !~ '(bersih|clean|cuci|sanitasi|disinfeksi|vakum|vacuum)';

  UPDATE "services"
  SET "categoryId" = core_category_id,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "categoryId" <> core_category_id;

  DELETE FROM "service_categories"
  WHERE "id" <> core_category_id;

  UPDATE "service_categories"
  SET "name" = 'Kebersihan',
      "slug" = 'kebersihan',
      "icon" = '✦',
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "id" = core_category_id;
END $$;

COMMIT;
