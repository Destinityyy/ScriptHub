begin;

-- Widen theme_preference from the 3-value enum to TEXT so the 21 custom
-- Nova Auth themes (plus SYSTEM) can be persisted per account.
-- Legacy LIGHT/DARK aliases migrate to their gradient successors.
alter table public.nova_profiles alter column theme_preference drop default;
alter table public.nova_profiles alter column theme_preference type text using theme_preference::text;

update public.nova_profiles set theme_preference = 'PEARL_WHITE' where theme_preference = 'LIGHT';
update public.nova_profiles set theme_preference = 'CHARCOAL' where theme_preference = 'DARK';
update public.nova_profiles set theme_preference = 'SYSTEM'
  where theme_preference is null or btrim(theme_preference) = '';

alter table public.nova_profiles alter column theme_preference set default 'SYSTEM';

alter table public.nova_profiles drop constraint if exists nova_profiles_theme_preference_check;
alter table public.nova_profiles add constraint nova_profiles_theme_preference_check
  check (theme_preference in (
    'SYSTEM',
    'CHARCOAL', 'PEARL_WHITE', 'MIDNIGHT_BLUE', 'GALAXY_PURPLE', 'COSMIC_VIOLET',
    'COTTON_CANDY', 'ARCTIC_FROST', 'NEON_BLUE', 'EMERALD_DARK', 'SUNSET',
    'BLOOD_RED', 'CYANIC', 'AMBER_GLOW', 'DEEP_VIOLET', 'NEON_CYBER',
    'NEON_PURPLE', 'ROYAL_BLUE', 'DEEP_OCEAN', 'ORANGE', 'AMOLED', 'ASH_GRAY'
  ));

-- Defensive clamp: any row that somehow holds an unexpected value fails closed to SYSTEM.
update public.nova_profiles set theme_preference = 'SYSTEM'
  where theme_preference not in (
    'SYSTEM',
    'CHARCOAL', 'PEARL_WHITE', 'MIDNIGHT_BLUE', 'GALAXY_PURPLE', 'COSMIC_VIOLET',
    'COTTON_CANDY', 'ARCTIC_FROST', 'NEON_BLUE', 'EMERALD_DARK', 'SUNSET',
    'BLOOD_RED', 'CYANIC', 'AMBER_GLOW', 'DEEP_VIOLET', 'NEON_CYBER',
    'NEON_PURPLE', 'ROYAL_BLUE', 'DEEP_OCEAN', 'ORANGE', 'AMOLED', 'ASH_GRAY'
  );

commit;
