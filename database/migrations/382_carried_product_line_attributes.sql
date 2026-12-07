-- Migration 382: carried-product line attribute vocabulary
--
-- First calibration slice for product-demand attribution. These are controlled
-- "known to carry" product lines seeded from real Search Console demand; they
-- are not inventory, stock, price, or availability claims.
--
-- Storage model: reusable definitions live here; owner-confirmed selections are
-- written by the existing claim/intake paths into directory_listings_list.attributes.
-- Convention: group_key='product_lines', attribute_key prefix 'carries_'.

BEGIN;

INSERT INTO directory_attribute_definitions
  (attribute_key, label, group_key, applies_to_categories, default_source_platform, sort_order)
VALUES
  ('carries_dried_fish_seafood', 'Dried fish & seafood', 'product_lines',
   ARRAY[
     'african grocery store','african-grocery-store',
     'asian grocery store','asian-grocery-store',
     'burmese grocery store','burmese-grocery-store',
     'caribbean grocery store','caribbean-grocery-store',
     'ethiopian grocery store','ethiopian-grocery-store',
     'international grocery store','international-grocery-store'
   ], NULL, 10),
  ('carries_soursop', 'Soursop', 'product_lines',
   ARRAY[
     'african grocery store','african-grocery-store',
     'asian grocery store','asian-grocery-store',
     'caribbean grocery store','caribbean-grocery-store',
     'hispanic grocery store','hispanic-grocery-store',
     'international grocery store','international-grocery-store'
   ], NULL, 20),
  ('carries_akawi_cheese', 'Akawi cheese', 'product_lines',
   ARRAY[
     'middle eastern grocery store','middle-eastern-grocery-store',
     'halal grocery store','halal-grocery-store',
     'international grocery store','international-grocery-store',
     'mediterranean grocery store','mediterranean-grocery-store'
   ], NULL, 30),
  ('carries_taharka_ice_cream', 'Taharka Brothers ice cream', 'product_lines',
   ARRAY[
     'grocery store','grocery-store',
     'convenience store','convenience-store',
     'specialty food store','specialty-food-store',
     'ice cream shop','ice-cream-shop'
   ], NULL, 40),
  ('carries_huel', 'Huel', 'product_lines',
   ARRAY[
     'grocery store','grocery-store',
     'convenience store','convenience-store',
     'health food store','health-food-store',
     'specialty food store','specialty-food-store'
   ], NULL, 50),
  ('carries_stonewall_kitchen', 'Stonewall Kitchen products', 'product_lines',
   ARRAY[
     'grocery store','grocery-store',
     'specialty food store','specialty-food-store',
     'gourmet grocery store','gourmet-grocery-store',
     'convenience store','convenience-store'
   ], NULL, 60),
  ('carries_essential_everyday', 'Essential Everyday products', 'product_lines',
   ARRAY[
     'grocery store','grocery-store',
     'convenience store','convenience-store',
     'supermarket','supermarket'
   ], NULL, 70),
  ('carries_freakin_pickles', 'Freakin pickles', 'product_lines',
   ARRAY[
     'grocery store','grocery-store',
     'convenience store','convenience-store',
     'specialty food store','specialty-food-store'
   ], NULL, 80),
  ('carries_no_mans_land_jerky', 'No Man''s Land jerky', 'product_lines',
   ARRAY[
     'grocery store','grocery-store',
     'convenience store','convenience-store',
     'specialty food store','specialty-food-store',
     'butcher shop','butcher-shop'
   ], NULL, 90),
  ('carries_row7_seeds', 'Row 7 seeds', 'product_lines',
   ARRAY[
     'garden center','garden-center',
     'grocery store','grocery-store',
     'specialty food store','specialty-food-store',
     'farmers market','farmers-market'
   ], NULL, 100)
ON CONFLICT (attribute_key) DO UPDATE SET
  label = EXCLUDED.label,
  group_key = EXCLUDED.group_key,
  applies_to_categories = EXCLUDED.applies_to_categories,
  default_source_platform = EXCLUDED.default_source_platform,
  sort_order = EXCLUDED.sort_order,
  is_active = true,
  updated_at = now();

COMMIT;
