import { createClient } from '@supabase/supabase-js';

// Credenciales proporcionadas por el usuario
const SUPABASE_URL = 'https://iaxnkthhljhpvyafbxxi.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlheG5rdGhobGpocHZ5YWZieHhpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM0OTcwODAsImV4cCI6MjA3OTA3MzA4MH0.wG7QIj1vn9lK8bHp96tyahHA38Giidx4sVOC50NlRQ8';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);