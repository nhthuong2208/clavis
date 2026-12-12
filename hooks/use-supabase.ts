"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Browser Supabase client (anon key; every query is guarded by RLS). */
export function useSupabase() {
  const [client] = useState(createClient);
  return client;
}
