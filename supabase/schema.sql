-- =============================================================================
-- Add file_url and file_name columns to subject_notes table
-- =============================================================================

-- Add file_url column if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'subject_notes' AND column_name = 'file_url'
    ) THEN
        ALTER TABLE subject_notes ADD COLUMN file_url TEXT;
    END IF;
END $$;

-- Add file_name column if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'subject_notes' AND column_name = 'file_name'
    ) THEN
        ALTER TABLE subject_notes ADD COLUMN file_name TEXT;
    END IF;
END $$;

SELECT 'subject_notes columns added successfully' AS status;

-- =============================================================================
-- Fix RLS policies for subject_notes
-- =============================================================================

-- Enable Row Level Security
ALTER TABLE subject_notes ENABLE ROW LEVEL SECURITY;

-- Drop all existing policies on subject_notes (ignore errors if they don't exist)
DO $$
BEGIN
  DROP POLICY IF EXISTS "subject_notes_all" ON subject_notes;
EXCEPTION WHEN undefined_object THEN null;
END $$;

DO $$
BEGIN
  DROP POLICY IF EXISTS "teachers_can_view_notes" ON subject_notes;
EXCEPTION WHEN undefined_object THEN null;
END $$;

DO $$
BEGIN
  DROP POLICY IF EXISTS "teachers_can_insert_notes" ON subject_notes;
EXCEPTION WHEN undefined_object THEN null;
END $$;

DO $$
BEGIN
  DROP POLICY IF EXISTS "teachers_can_update_notes" ON subject_notes;
EXCEPTION WHEN undefined_object THEN null;
END $$;

DO $$
BEGIN
  DROP POLICY IF EXISTS "teachers_can_delete_notes" ON subject_notes;
EXCEPTION WHEN undefined_object THEN null;
END $$;

DO $$
BEGIN
  DROP POLICY IF EXISTS "students_can_view_notes" ON subject_notes;
EXCEPTION WHEN undefined_object THEN null;
END $$;

-- Create policy to allow all authenticated users to access notes (for MVP)
CREATE POLICY "subject_notes_all" ON subject_notes
FOR ALL USING (auth.role() = 'authenticated') WITH CHECK (auth.role() = 'authenticated');

-- Grant privileges to authenticated role
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subject_notes TO authenticated;

SELECT 'subject_notes RLS policies updated successfully' AS status;

-- =============================================================================
-- Create storage bucket for note files
-- =============================================================================

-- Insert storage bucket for note files
INSERT INTO storage.buckets (id, name, public)
VALUES ('note-files', 'note-files', true)
ON CONFLICT (id) DO NOTHING;

-- Drop existing storage policies if they exist
DROP POLICY IF EXISTS "public_note_files" ON storage.objects;
DROP POLICY IF EXISTS "authenticated_upload_note_files" ON storage.objects;
DROP POLICY IF EXISTS "authenticated_delete_note_files" ON storage.objects;

-- Create policy for public access to note files
CREATE POLICY "public_note_files" ON storage.objects
FOR SELECT USING (bucket_id = 'note-files');

-- Create policy for authenticated users to upload note files
CREATE POLICY "authenticated_upload_note_files" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'note-files' AND
  auth.role() = 'authenticated'
);

-- Create policy for authenticated users to delete note files
CREATE POLICY "authenticated_delete_note_files" ON storage.objects
FOR DELETE USING (
  bucket_id = 'note-files' AND
  auth.role() = 'authenticated'
);

SELECT 'note-files storage bucket created successfully' AS status;
