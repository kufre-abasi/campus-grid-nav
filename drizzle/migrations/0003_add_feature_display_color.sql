ALTER TABLE public.features ADD COLUMN IF NOT EXISTS color text;
ALTER TABLE public.features ADD CONSTRAINT features_color_hex_check CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$');
COMMENT ON COLUMN public.features.color IS 'Optional map display color in six-digit hex; null uses category styling.';