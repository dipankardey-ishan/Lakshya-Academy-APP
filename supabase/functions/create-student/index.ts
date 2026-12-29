import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return reply({ error: "Please login as admin first." }, 401);

    const projectUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!projectUrl || !anonKey || !serviceKey) {
      return reply({ error: "Supabase Edge Function secrets are not configured." }, 500);
    }

    const token = authHeader.replace(/^Bearer\s+/i, "");
    const authClient = createClient(projectUrl, anonKey);
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "Invalid login session." }, 401);

    const adminClient = createClient(projectUrl, serviceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

const { data: adminProfile, error: profileCheckError } = await adminClient
  .from("profiles")
  .select("id, full_name, role")
  .eq("id", authData.user.id)
  .maybeSingle();

if (profileCheckError) {
  return reply({
    error: "Admin profile lookup failed.",
    details: profileCheckError.message,
  }, 500);
}

if (!adminProfile) {
  return reply({
    error: "Admin profile not found.",
    user_id: authData.user.id,
  }, 403);
}

if (adminProfile.role !== "admin") {
  return reply({
    error: "This account is not an admin.",
    detected_role: adminProfile.role,
  }, 403);
}

    const body = await req.json();
    const full_name = String(body.full_name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const batch_id = String(body.batch_id || "");
    const guardian_name = String(body.guardian_name || "").trim();
    const mobile = String(body.mobile || "").trim();
    const admission_fee = Number(body.admission_fee || 0);

    if (!full_name || !email || !password || !batch_id) {
      return reply({ error: "Name, email, password and batch are required." }, 400);
    }
    if (password.length < 8) return reply({ error: "Password must be at least 8 characters." }, 400);
    if (!Number.isFinite(admission_fee) || admission_fee < 0) {
      return reply({ error: "Admission fee must be a valid non-negative amount." }, 400);
    }

    const { data: batch, error: batchError } = await adminClient
      .from("batches").select("id").eq("id", batch_id).eq("active", true).maybeSingle();
    if (batchError || !batch) return reply({ error: "Selected batch does not exist or is inactive." }, 400);

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email, password, email_confirm: true,
    });
    if (createError || !created.user) return reply({ error: createError?.message || "Could not create login." }, 400);

    const studentId = created.user.id;
    const { error: insertProfileError } = await adminClient.from("profiles").insert({
      id: studentId, full_name, role: "student",
    });
    if (insertProfileError) {
      await adminClient.auth.admin.deleteUser(studentId);
      return reply({ error: "Profile creation failed: " + insertProfileError.message }, 400);
    }

    const { error: enrollmentError } = await adminClient.from("enrollments").insert({
      student_id: studentId, batch_id,
    });
    if (enrollmentError) {
      await adminClient.from("profiles").delete().eq("id", studentId);
      await adminClient.auth.admin.deleteUser(studentId);
      return reply({ error: "Batch assignment failed: " + enrollmentError.message }, 400);
    }

    return reply({
      success: true,
      student: { id: studentId, full_name, email, guardian_name, mobile, admission_fee },
      message: "Student account created and assigned to batch.",
    });
  } catch (err) {
    return reply({ error: err instanceof Error ? err.message : "Unexpected server error." }, 500);
  }
});
