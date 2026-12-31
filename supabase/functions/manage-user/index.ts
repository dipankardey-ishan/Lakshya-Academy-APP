
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const nowISO = () => new Date().toISOString();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
    Deno.env.get("BACKEND_SERVICE_KEY");

  if (!url || !anon || !serviceKey) {
    return json({ error: "Supabase environment configuration missing." }, 500);
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });

  let body: any;

  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const action = String(body.action || "");

  // --------------------------------------------------
  // 1. PUBLIC STUDENT REGISTRATION
  // Creates account, pending admission and ₹50 payment.
  // --------------------------------------------------

  if (action === "public_register") {
    const full_name = String(body.full_name || "").trim();
    const address = String(body.address || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const batch_id = String(body.batch_id || "");

    if (
      !full_name ||
      !address ||
      !email ||
      password.length < 8 ||
      !batch_id
    ) {
      return json({
        error: "Name, address, email, password and batch are required.",
      }, 400);
    }

    const { data: batch, error: batchError } = await admin
      .from("batches")
      .select("id,active,public_admission_enabled")
      .eq("id", batch_id)
      .maybeSingle();

    if (batchError) return json({ error: batchError.message }, 500);

    if (!batch || !batch.active || !batch.public_admission_enabled) {
      return json({
        error: "Public admission is closed for this batch.",
      }, 400);
    }

    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (createError || !created.user) {
      return json({
        error: createError?.message || "Could not create account.",
      }, 400);
    }

    const studentId = created.user.id;

    const { error: profileError } = await admin
      .from("profiles")
      .insert({
        id: studentId,
        full_name,
        address,
        role: "student",
        approval_status: "pending",
      });

    if (profileError) {
      await admin.auth.admin.deleteUser(studentId);
      return json({ error: profileError.message }, 400);
    }

    const { error: requestError } = await admin
      .from("student_admission_requests")
      .insert({
        student_id: studentId,
        batch_id,
        status: "pending",
      });

    if (requestError) {
      await admin.from("profiles").delete().eq("id", studentId);
      await admin.auth.admin.deleteUser(studentId);
      return json({ error: requestError.message }, 400);
    }

    // Registration fee is created only once at first registration.
    const { data: payment, error: paymentError } = await admin
      .from("student_payments")
      .insert({
        student_id: studentId,
        purpose: "registration",
        course_id: null,
        amount: 50,
        status: "pending",
      })
      .select("id,amount")
      .single();

    if (paymentError || !payment) {
      await admin.from("student_admission_requests")
        .delete().eq("student_id", studentId);
      await admin.from("profiles").delete().eq("id", studentId);
      await admin.auth.admin.deleteUser(studentId);

      return json({
        error: paymentError?.message || "Could not create registration payment.",
      }, 400);
    }

    return json({
      message: "Account created. Please login and complete the ₹50 registration payment.",
      student_id: studentId,
      payment_id: payment.id,
      amount: payment.amount,
      purpose: "registration",
    });
  }

  // --------------------------------------------------
  // PUBLIC APPLICATION STATUS LOOKUP (email + exact name)
  // Returns status-only information; no personal/payment proof data.
  // --------------------------------------------------
  if (action === "check_status") {
    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.full_name || "").trim();
    if (!email || !fullName) {
      return json({ error: "Email and full name are required." }, 400);
    }

    let matchedUser: any = null;
    for (let page = 1; page <= 100; page++) {
      const { data: users, error: usersError } = await admin.auth.admin.listUsers({
        page,
        perPage: 1000,
      });
      if (usersError) return json({ error: "Could not verify the admission details." }, 500);
      const found = (users?.users || []).find((user: any) =>
        String(user.email || "").trim().toLowerCase() === email
      );
      if (found) { matchedUser = found; break; }
      if (!users?.users || users.users.length < 1000) break;
    }

    if (!matchedUser) {
      return json({ error: "No admission record found. Check the email and full name you entered." }, 404);
    }

    const { data: student, error: studentError } = await admin
      .from("profiles")
      .select("id,full_name,role,approval_status")
      .eq("id", matchedUser.id)
      .maybeSingle();

    if (studentError) return json({ error: "Could not load admission status." }, 500);
    if (!student || student.role !== "student" ||
        student.full_name.trim().toLowerCase() !== fullName.toLowerCase()) {
      return json({ error: "No admission record found. Check the email and full name you entered." }, 404);
    }

    const { data: payments, error: paymentError } = await admin
      .from("student_payments")
      .select("id,purpose,course_id,status")
      .eq("student_id", student.id);
    if (paymentError) {
      // Keep the public response generic, but write the actual database error
      // to Supabase Edge Function logs for diagnosis.
      console.error("check_status: student_payments query failed", {
        code: paymentError.code,
        message: paymentError.message,
        details: paymentError.details,
        hint: paymentError.hint,
      });
      return json({ error: "Could not load payment status. Please contact the academy." }, 500);
    }

    const courseIds = [...new Set((payments || []).map((p: any) => p.course_id).filter(Boolean))];
    let courseNames: Record<string, string> = {};
    if (courseIds.length) {
      const { data: courseRows } = await admin.from("courses").select("id,name").in("id", courseIds);
      for (const course of courseRows || []) courseNames[course.id] = course.name;
    }

    const normalizedPayments = (payments || []).map((p: any) => ({
      id: p.id,
      purpose: p.purpose,
      course_name: p.course_id ? (courseNames[p.course_id] || "Course") : null,
      status: p.status,
    }));
    const registrationPayment = normalizedPayments.find((p: any) => p.purpose === "registration");
    const status = student.approval_status === "approved" ? "approved"
      : student.approval_status === "rejected" || registrationPayment?.status === "rejected" ? "rejected"
      : "pending";

    return json({
      status,
      message: status === "approved"
        ? `Welcome, ${student.full_name}! Your admission is approved.`
        : status === "rejected"
        ? "Your admission/payment request has been rejected. Please contact the academy regarding next steps."
        : "Your admission/payment request is Under Process. Please wait for the admin to review it.",
      payments: normalizedPayments,
    });
  }

  // --------------------------------------------------
  // 2. AUTHENTICATION
  // --------------------------------------------------

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");

  if (!token) {
    return json({ error: "Authentication required." }, 401);
  }

  const callerClient = createClient(url, anon, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: { persistSession: false },
  });

  const { data: authData, error: authError } =
    await callerClient.auth.getUser(token);

  if (authError || !authData.user) {
    return json({ error: "Invalid session." }, 401);
  }

  const callerId = authData.user.id;

  const { data: caller, error: callerError } = await admin
    .from("profiles")
    .select("id,role,approval_status")
    .eq("id", callerId)
    .single();

  if (callerError || !caller) {
    return json({ error: "Profile not found." }, 403);
  }

  const isAdmin =
    caller.role === "admin" &&
    caller.approval_status === "approved";

  const isTeacher =
    caller.role === "teacher" &&
    caller.approval_status === "approved";

  const isApprovedStudent =
    caller.role === "student" &&
    caller.approval_status === "approved";

  const isStudent = caller.role === "student";

  // --------------------------------------------------
  // 3. CREATE COURSE PAYMENT REQUEST
  // Registration payment must already be approved.
  // --------------------------------------------------

  if (action === "create_payment") {
    if (!isApprovedStudent) {
      return json({
        error: "Your registration must be approved before course payment.",
      }, 403);
    }

    const purpose = String(body.purpose || "");
    const course_id = body.course_id
      ? String(body.course_id)
      : null;

    if (purpose !== "course" || !course_id) {
      return json({ error: "Invalid course payment request." }, 400);
    }

    const { data: registration } = await admin
      .from("student_payments")
      .select("id")
      .eq("student_id", callerId)
      .eq("purpose", "registration")
      .eq("status", "approved")
      .maybeSingle();

    if (!registration) {
      return json({
        error: "Registration payment has not been approved.",
      }, 403);
    }

    // Load the course with the service-role client. maybeSingle() lets us
    // distinguish a missing course from a database/query error.
    const { data: course, error: courseError } = await admin
      .from("courses")
      .select("id,name,fee,active")
      .eq("id", course_id)
      .maybeSingle();

    if (courseError) {
      console.error("CREATE PAYMENT COURSE QUERY ERROR:", {
        course_id,
        code: courseError.code,
        message: courseError.message,
        details: courseError.details,
        hint: courseError.hint,
      });

      return json({
        error: "Course database query failed.",
        details: courseError.message,
        hint: "Check that SUPABASE_SERVICE_ROLE_KEY in the manage-user Edge Function is the project's real service_role key, then redeploy the function.",
      }, 500);
    }

    if (!course) {
      console.error("CREATE PAYMENT COURSE NOT FOUND:", { course_id });
      return json({
        error: "Course ID not found.",
        course_id,
      }, 404);
    }

    if (course.active !== true) {
      return json({
        error: "This course is currently inactive.",
      }, 400);
    }

    const amount = Number(course.fee);

    if (!Number.isFinite(amount) || amount <= 0) {
      return json({
        error: "Course fee is not configured by the admin. Set a fee greater than ₹0 for this course, then try again.",
      }, 400);
    }

    const { data: existing } = await admin
      .from("course_enrollments")
      .select("id,status")
      .eq("student_id", callerId)
      .eq("course_id", course_id)
      .maybeSingle();

    if (existing) {
      return json({
        error: "You have already applied for this course.",
      }, 409);
    }

    // Reuse an existing pending payment instead of creating a duplicate.
    // If the student has already submitted the proof, the frontend will show
    // the Under Review state; otherwise it will reopen the existing upload form.
    const { data: pendingPayment, error: pendingPaymentError } = await admin
      .from("student_payments")
      .select("id,amount,utr_number,screenshot_path,submitted_at,status")
      .eq("student_id", callerId)
      .eq("course_id", course_id)
      .eq("purpose", "course")
      .eq("status", "pending")
      .order("submitted_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pendingPaymentError) {
      return json({
        error: "Could not check existing course payment.",
        details: pendingPaymentError.message,
      }, 500);
    }

    if (pendingPayment) {
      return json({
        message: pendingPayment.screenshot_path
          ? "Your course payment proof is already submitted and is under admin review."
          : "A pending course payment was found. Complete the payment and upload proof.",
        payment_id: pendingPayment.id,
        amount: pendingPayment.amount,
        course_name: course.name,
        already_pending: true,
        proof_submitted: Boolean(pendingPayment.screenshot_path && pendingPayment.utr_number),
        status: pendingPayment.status,
      });
    }

    const { data: payment, error: paymentError } = await admin
      .from("student_payments")
      .insert({
        student_id: callerId,
        purpose: "course",
        course_id,
        amount,
        status: "pending",
      })
      .select("id,amount")
      .single();

    if (paymentError || !payment) {
      return json({
        error: paymentError?.message || "Payment request failed.",
      }, 400);
    }

    return json({
      message: "Course payment request created.",
      payment_id: payment.id,
      amount: payment.amount,
      course_name: course.name,
    });
  }

  // --------------------------------------------------
  // 4. SUBMIT PAYMENT SCREENSHOT AND UTR
  // --------------------------------------------------

  if (action === "submit_payment_proof") {
    if (!isStudent) {
      return json({ error: "Student account required." }, 403);
    }

    const payment_id = String(body.payment_id || "");
    const screenshot_path = String(body.screenshot_path || "");
    const utr_number = String(body.utr_number || "").trim();

    if (!payment_id || !screenshot_path || !utr_number) {
      return json({
        error: "Payment ID, screenshot and UTR are required.",
      }, 400);
    }

    if (
      !screenshot_path.startsWith(`${callerId}/`) ||
      screenshot_path.includes("..")
    ) {
      return json({ error: "Invalid screenshot path." }, 403);
    }

    const { data: payment, error: paymentError } = await admin
      .from("student_payments")
      .select("id,student_id,status")
      .eq("id", payment_id)
      .eq("student_id", callerId)
      .single();

    if (
      paymentError ||
      !payment ||
      payment.status !== "pending"
    ) {
      return json({
        error: "Pending payment request not found.",
      }, 404);
    }

    // Verify that the object exists in the private bucket.
    const folder = callerId;
    const fileName = screenshot_path.slice(folder.length + 1);

    const { data: files, error: storageError } = await admin.storage
      .from("payment-proofs")
      .list(folder, { search: fileName });

    if (storageError) {
      return json({ error: storageError.message }, 400);
    }

    if (!files?.some((file) => file.name === fileName)) {
      return json({
        error: "Uploaded screenshot not found.",
      }, 400);
    }

    const { error: updateError } = await admin
      .from("student_payments")
      .update({
        screenshot_path,
        utr_number,
        submitted_at: nowISO(),
        screenshot_expires_at:
          new Date(Date.now() + 7 * 86400000).toISOString(),
        screenshot_deleted_at: null,
      })
      .eq("id", payment_id)
      .eq("student_id", callerId)
      .eq("status", "pending");

    if (updateError) {
      return json({ error: updateError.message }, 400);
    }

    return json({
      message: "Payment proof submitted. Please wait up to 48 hours for admin review.",
    });
  }

  // --------------------------------------------------
  // 5. ADMIN PAYMENT REVIEW
  // --------------------------------------------------

  if (action === "review_payment") {
    if (!isAdmin) {
      return json({
        error: "Only approved admin can review payments.",
      }, 403);
    }

    const payment_id = String(body.payment_id || "");
    const decision = String(body.decision || "");
    const rejection_reason =
      String(body.rejection_reason || "").trim();

    if (
      !payment_id ||
      !["approved", "rejected"].includes(decision)
    ) {
      return json({ error: "Invalid payment review." }, 400);
    }

    if (decision === "rejected" && rejection_reason.length < 3) {
      return json({ error: "A rejection reason of at least 3 characters is required." }, 400);
    }

    const { data: payment, error: paymentError } = await admin
      .from("student_payments")
      .select("*")
      .eq("id", payment_id)
      .single();

    if (paymentError || !payment) {
      return json({ error: "Payment not found." }, 404);
    }

    if (
      payment.status !== "pending" ||
      !payment.screenshot_path ||
      !payment.utr_number
    ) {
      return json({
        error: "Payment is incomplete or already reviewed.",
      }, 409);
    }

    // Confirm the screenshot still exists before approval.
    const { data: signedFile, error: signedError } = await admin.storage
      .from("payment-proofs")
      .createSignedUrl(payment.screenshot_path, 60);

    if (signedError || !signedFile?.signedUrl) {
      return json({
        error: "Payment screenshot is unavailable. Ask student to upload again.",
      }, 400);
    }

    const now = nowISO();

    // Registration payment approval.
    if (payment.purpose === "registration" && decision === "approved") {
      const { data: request, error: requestError } = await admin
        .from("student_admission_requests")
        .select("student_id,batch_id,status")
        .eq("student_id", payment.student_id)
        .single();

      if (requestError || !request || request.status !== "pending") {
        return json({
          error: "Pending admission request not found.",
        }, 404);
      }

      const { error: enrollError } = await admin
        .from("enrollments")
        .upsert(
          {
            student_id: payment.student_id,
            batch_id: request.batch_id,
          },
          { onConflict: "student_id,batch_id" },
        );

      if (enrollError) {
        return json({ error: enrollError.message }, 400);
      }

      const { error: profileError } = await admin
        .from("profiles")
        .update({
          approval_status: "approved",
          approved_by: callerId,
          approved_at: now,
        })
        .eq("id", payment.student_id)
        .eq("role", "student");

      if (profileError) {
        return json({ error: profileError.message }, 400);
      }

      const { error: admissionError } = await admin
        .from("student_admission_requests")
        .update({
          status: "approved",
          reviewed_by: callerId,
          reviewed_at: now,
        })
        .eq("student_id", payment.student_id);

      if (admissionError) {
        return json({ error: admissionError.message }, 400);
      }
    }

    // Course payment approval.
    if (payment.purpose === "course" && decision === "approved") {
      const { data: registration } = await admin
        .from("student_payments")
        .select("id")
        .eq("student_id", payment.student_id)
        .eq("purpose", "registration")
        .eq("status", "approved")
        .maybeSingle();

      if (!registration) {
        return json({
          error: "Student registration is not approved.",
        }, 403);
      }

      const { data: enrollment, error: enrollmentError } = await admin
        .from("course_enrollments")
        .select("id,status")
        .eq("student_id", payment.student_id)
        .eq("course_id", payment.course_id)
        .maybeSingle();

      if (enrollmentError) {
        return json({ error: enrollmentError.message }, 400);
      }

      if (enrollment) {
        return json({
          error: "Course application already exists. Review it separately.",
        }, 409);
      }

      const { error: insertError } = await admin
        .from("course_enrollments")
        .insert({
          student_id: payment.student_id,
          course_id: payment.course_id,
          status: "approved",
        });

      if (insertError) {
        return json({ error: insertError.message }, 400);
      }
    }

    // Mark payment only after the related approval operations.
    const { data: updated, error: updateError } = await admin
      .from("student_payments")
      .update({
        status: decision,
        reviewed_at: now,
        reviewed_by: callerId,
        rejection_reason: decision === "rejected" ? rejection_reason : null,
        refund_status: "not_required",
        refund_qr_path: null,
        refund_requested_at: null,
        refund_returned_at: null,
        refund_processed_by: null,
      })
      .eq("id", payment_id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (updateError || !updated) {
      return json({
        error: updateError?.message || "Payment status was changed already.",
      }, 409);
    }

    if (decision === "rejected" && payment.purpose === "registration") {
      await admin.from("student_admission_requests")
        .update({
          status: "rejected",
          reviewed_by: callerId,
          reviewed_at: now,
        })
        .eq("student_id", payment.student_id);
    }

    return json({
      message: `Payment ${decision} successfully.`,
    });
  }

  // --------------------------------------------------
  // STUDENT REFUND QR SUBMISSION (registration or course payment)
  // --------------------------------------------------
  if (action === "submit_refund_qr") {
    if (!isStudent || caller.approval_status === "rejected") {
      // A rejected registration profile must still be able to submit a refund QR.
      // The profile's rejected status is expected here; role is the key check.
      if (caller.role !== "student") return json({ error: "Student account required." }, 403);
    }
    const payment_id = String(body.payment_id || "");
    const refund_qr_path = String(body.refund_qr_path || "");
    if (!payment_id || !refund_qr_path) return json({ error: "Payment and refund QR are required." }, 400);
    const expectedPrefix = `${callerId}/${payment_id}/`;
    if (
      !refund_qr_path.startsWith(expectedPrefix) ||
      refund_qr_path.includes("..") ||
      refund_qr_path.includes("\\")
    ) {
      return json({ error: "Invalid refund QR path." }, 403);
    }
    const { data: payment, error: paymentError } = await admin.from("student_payments")
      .select("id,student_id,status,refund_status,purpose,course_id,amount")
      .eq("id", payment_id).eq("student_id", callerId).maybeSingle();
    if (paymentError || !payment || payment.status !== "rejected") {
      return json({ error: "Rejected payment not found." }, 404);
    }
    if (payment.refund_status === "returned") return json({ error: "This exact payment has already been refunded." }, 409);
    if (payment.refund_status === "requested") return json({ error: "A refund QR has already been submitted for this exact payment. Please wait for Admin processing." }, 409);
    if (!["registration","course"].includes(payment.purpose)) return json({ error: "This payment type is not refundable." }, 400);
    const folder = `${callerId}/${payment_id}`;
    const fileName = refund_qr_path.slice(folder.length + 1);
    const { data: files, error: storageError } = await admin.storage
      .from("refund-proofs")
      .list(folder, { search: fileName, limit: 100 });
    if (storageError) return json({ error: storageError.message }, 400);
    if (!files?.some((file:any) => file.name === fileName)) {
      return json({ error: "Uploaded refund QR was not found in this payment's folder." }, 400);
    }
    const { error: updateError } = await admin.from("student_payments").update({
      refund_qr_path,
      refund_status: "requested",
      refund_requested_at: nowISO(),
      refund_returned_at: null,
      refund_processed_by: null
    }).eq("id", payment_id).eq("student_id", callerId).eq("status", "rejected");
    if (updateError) return json({ error: updateError.message }, 400);
    return json({
      message: `Refund QR submitted for ${payment.purpose === "registration" ? "registration fee" : "the rejected course payment"} only (₹${Number(payment.amount).toFixed(2)}).`,
      payment_id: payment.id, purpose: payment.purpose, course_id: payment.course_id, amount: payment.amount
    });
  }

  // --------------------------------------------------
  // ADMIN CONFIRMS THAT A REJECTED PAYMENT WAS REFUNDED
  // --------------------------------------------------
  if (action === "mark_refund_returned") {
    if (!isAdmin) return json({ error: "Only an approved admin can confirm a refund." }, 403);
    const payment_id = String(body.payment_id || "");
    if (!payment_id) return json({ error: "Payment ID is required." }, 400);
    const { data: payment, error: paymentError } = await admin.from("student_payments")
      .select("id,status,refund_status,refund_qr_path,purpose,course_id,amount")
      .eq("id", payment_id).maybeSingle();
    if (paymentError || !payment || payment.status !== "rejected") return json({ error: "Rejected payment not found." }, 404);
    if (!payment.refund_qr_path || payment.refund_status !== "requested") {
      return json({ error: "Student has not submitted a refund QR yet." }, 409);
    }
    const { error: updateError } = await admin.from("student_payments").update({
      refund_status: "returned",
      refund_returned_at: nowISO(),
      refund_processed_by: callerId
    }).eq("id", payment_id).eq("status", "rejected").eq("refund_status", "requested");
    if (updateError) return json({ error: updateError.message }, 400);
    return json({
      message: `Refund marked as returned for ${payment.purpose === "registration" ? "registration fee" : "course payment"} (₹${Number(payment.amount).toFixed(2)}).`,
      payment_id: payment.id, purpose: payment.purpose, course_id: payment.course_id, amount: payment.amount
    });
  }

  // --------------------------------------------------
  // 6. CREATE STUDENT / TEACHER ACCOUNT
  // Existing staff functionality retained.
  // --------------------------------------------------

  if (action === "create_user") {
    if (!isAdmin && !isTeacher) {
      return json({ error: "Approved staff account required." }, 403);
    }

    const role = String(body.role || "");

    const allowed = isAdmin
      ? ["student", "teacher"]
      : ["student"];

    if (!allowed.includes(role)) {
      return json({
        error: "You are not allowed to create this role.",
      }, 403);
    }

    const full_name = String(body.full_name || "").trim();
    const address = String(body.address || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    const batch_ids = Array.isArray(body.batch_ids)
      ? [...new Set(body.batch_ids.map(String))]
      : [];

    if (
      !full_name ||
      !address ||
      !email ||
      password.length < 8 ||
      batch_ids.length === 0
    ) {
      return json({
        error: "All fields and at least one batch are required.",
      }, 400);
    }

    const { data: validBatches, error: batchError } = await admin
      .from("batches")
      .select("id")
      .in("id", batch_ids)
      .eq("active", true);

    if (batchError) return json({ error: batchError.message }, 500);

    if ((validBatches || []).length !== batch_ids.length) {
      return json({
        error: "One or more selected batches are unavailable.",
      }, 400);
    }

    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (createError || !created.user) {
      return json({
        error: createError?.message || "Could not create account.",
      }, 400);
    }

    const studentOrTeacherId = created.user.id;

    const { error: profileError } = await admin
      .from("profiles")
      .insert({
        id: studentOrTeacherId,
        full_name,
        address,
        role,
        // Teacher accounts are created as approved and do not pay registration fees.
        // Student accounts remain pending until their ₹50 registration payment is approved.
        approval_status: role === "teacher" ? "approved" : "pending",
        created_by: callerId,
      });

    if (profileError) {
      await admin.auth.admin.deleteUser(studentOrTeacherId);
      return json({ error: profileError.message }, 400);
    }

    if (role === "teacher") {
      const teacherLinks = batch_ids.map((batch_id: string) => ({
        teacher_id: studentOrTeacherId, batch_id, created_by: callerId,
      }));
      const { error: relationError } = await admin.from("teacher_batches").insert(teacherLinks);
      if (relationError) {
        await admin.from("profiles").delete().eq("id", studentOrTeacherId);
        await admin.auth.admin.deleteUser(studentOrTeacherId);
        return json({ error: relationError.message }, 400);
      }
      return json({ message: "Teacher account created successfully. No registration fee is required." });
    }

    if (role === "teacher") {
      return json({
        message: "Teacher account created and approved. No registration fee is required.",
        user_id: studentOrTeacherId,
        amount: 0
      });
    }

    // Staff-created students follow the standard ₹50 registration approval flow.
    const { error: requestError } = await admin.from("student_admission_requests").insert({
      student_id: studentOrTeacherId, batch_id: batch_ids[0], status: "pending",
    });
    if (requestError) {
      await admin.from("profiles").delete().eq("id", studentOrTeacherId);
      await admin.auth.admin.deleteUser(studentOrTeacherId);
      return json({ error: requestError.message }, 400);
    }
    const { data: registrationPayment, error: registrationPaymentError } = await admin
      .from("student_payments").insert({
        student_id: studentOrTeacherId, purpose: "registration", course_id: null,
        amount: 50, status: "pending",
      }).select("id").single();
    if (registrationPaymentError || !registrationPayment) {
      await admin.from("student_admission_requests").delete().eq("student_id", studentOrTeacherId);
      await admin.from("profiles").delete().eq("id", studentOrTeacherId);
      await admin.auth.admin.deleteUser(studentOrTeacherId);
      return json({ error: registrationPaymentError?.message || "Could not create registration payment." }, 400);
    }
    return json({
      message: "Student account created. The student must pay the ₹50 registration fee and upload proof before admission approval.",
      payment_id: registrationPayment.id,
      amount: 50,
    });
  }

  // --------------------------------------------------
  // 7. LEGACY REGISTRATION REVIEW DISABLED
  // Payment approval must be used instead.
  // --------------------------------------------------

  if (action === "review_registration") {
    if (!isAdmin) {
      return json({ error: "Only admin can review registrations." }, 403);
    }

    return json({
      error: "Use review_payment to approve or reject registration payments.",
    }, 400);
  }

  return json({ error: "Unknown action." }, 400);
});

import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const nowISO = () => new Date().toISOString();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
    Deno.env.get("BACKEND_SERVICE_KEY");

  if (!url || !anon || !serviceKey) {
    return json({ error: "Supabase environment configuration missing." }, 500);
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });

  let body: any;

  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const action = String(body.action || "");

  // --------------------------------------------------
  // 1. PUBLIC STUDENT REGISTRATION
  // Creates account, pending admission and ₹50 payment.
  // --------------------------------------------------

  if (action === "public_register") {
    const full_name = String(body.full_name || "").trim();
    const address = String(body.address || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const batch_id = String(body.batch_id || "");

    if (
      !full_name ||
      !address ||
      !email ||
      password.length < 8 ||
      !batch_id
    ) {
      return json({
        error: "Name, address, email, password and batch are required.",
      }, 400);
    }

    const { data: batch, error: batchError } = await admin
      .from("batches")
      .select("id,active,public_admission_enabled")
      .eq("id", batch_id)
      .maybeSingle();

    if (batchError) return json({ error: batchError.message }, 500);

    if (!batch || !batch.active || !batch.public_admission_enabled) {
      return json({
        error: "Public admission is closed for this batch.",
      }, 400);
    }

    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (createError || !created.user) {
      return json({
        error: createError?.message || "Could not create account.",
      }, 400);
    }

    const studentId = created.user.id;

    const { error: profileError } = await admin
      .from("profiles")
      .insert({
        id: studentId,
        full_name,
        address,
        role: "student",
        approval_status: "pending",
      });

    if (profileError) {
      await admin.auth.admin.deleteUser(studentId);
      return json({ error: profileError.message }, 400);
    }

    const { error: requestError } = await admin
      .from("student_admission_requests")
      .insert({
        student_id: studentId,
        batch_id,
        status: "pending",
      });

    if (requestError) {
      await admin.from("profiles").delete().eq("id", studentId);
      await admin.auth.admin.deleteUser(studentId);
      return json({ error: requestError.message }, 400);
    }

    // Registration fee is created only once at first registration.
    const { data: payment, error: paymentError } = await admin
      .from("student_payments")
      .insert({
        student_id: studentId,
        purpose: "registration",
        course_id: null,
        amount: 50,
        status: "pending",
      })
      .select("id,amount")
      .single();

    if (paymentError || !payment) {
      await admin.from("student_admission_requests")
        .delete().eq("student_id", studentId);
      await admin.from("profiles").delete().eq("id", studentId);
      await admin.auth.admin.deleteUser(studentId);

      return json({
        error: paymentError?.message || "Could not create registration payment.",
      }, 400);
    }

    return json({
      message: "Account created. Please login and complete the ₹50 registration payment.",
      student_id: studentId,
      payment_id: payment.id,
      amount: payment.amount,
      purpose: "registration",
    });
  }

  // --------------------------------------------------
  // PUBLIC APPLICATION STATUS LOOKUP (email + exact name)
  // Returns status-only information; no personal/payment proof data.
  // --------------------------------------------------
  if (action === "check_status") {
    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.full_name || "").trim();
    if (!email || !fullName) {
      return json({ error: "Email and full name are required." }, 400);
    }

    let matchedUser: any = null;
    for (let page = 1; page <= 100; page++) {
      const { data: users, error: usersError } = await admin.auth.admin.listUsers({
        page,
        perPage: 1000,
      });
      if (usersError) return json({ error: "Could not verify the admission details." }, 500);
      const found = (users?.users || []).find((user: any) =>
        String(user.email || "").trim().toLowerCase() === email
      );
      if (found) { matchedUser = found; break; }
      if (!users?.users || users.users.length < 1000) break;
    }

    if (!matchedUser) {
      return json({ error: "No admission record found. Check the email and full name you entered." }, 404);
    }

    const { data: student, error: studentError } = await admin
      .from("profiles")
      .select("id,full_name,role,approval_status")
      .eq("id", matchedUser.id)
      .maybeSingle();

    if (studentError) return json({ error: "Could not load admission status." }, 500);
    if (!student || student.role !== "student" ||
        student.full_name.trim().toLowerCase() !== fullName.toLowerCase()) {
      return json({ error: "No admission record found. Check the email and full name you entered." }, 404);
    }

    const { data: payments, error: paymentError } = await admin
      .from("student_payments")
      .select("id,purpose,course_id,status")
      .eq("student_id", student.id);
    if (paymentError) {
      // Keep the public response generic, but write the actual database error
      // to Supabase Edge Function logs for diagnosis.
      console.error("check_status: student_payments query failed", {
        code: paymentError.code,
        message: paymentError.message,
        details: paymentError.details,
        hint: paymentError.hint,
      });
      return json({ error: "Could not load payment status. Please contact the academy." }, 500);
    }

    const courseIds = [...new Set((payments || []).map((p: any) => p.course_id).filter(Boolean))];
    let courseNames: Record<string, string> = {};
    if (courseIds.length) {
      const { data: courseRows } = await admin.from("courses").select("id,name").in("id", courseIds);
      for (const course of courseRows || []) courseNames[course.id] = course.name;
    }

    const normalizedPayments = (payments || []).map((p: any) => ({
      id: p.id,
      purpose: p.purpose,
      course_name: p.course_id ? (courseNames[p.course_id] || "Course") : null,
      status: p.status,
    }));
    const registrationPayment = normalizedPayments.find((p: any) => p.purpose === "registration");
    const status = student.approval_status === "approved" ? "approved"
      : student.approval_status === "rejected" || registrationPayment?.status === "rejected" ? "rejected"
      : "pending";

    return json({
      status,
      message: status === "approved"
        ? `Welcome, ${student.full_name}! Your admission is approved.`
        : status === "rejected"
        ? "Your admission/payment request has been rejected. Please contact the academy regarding next steps."
        : "Your admission/payment request is Under Process. Please wait for the admin to review it.",
      payments: normalizedPayments,
    });
  }

  // --------------------------------------------------
  // 2. AUTHENTICATION
  // --------------------------------------------------

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");

  if (!token) {
    return json({ error: "Authentication required." }, 401);
  }

  const callerClient = createClient(url, anon, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: { persistSession: false },
  });

  const { data: authData, error: authError } =
    await callerClient.auth.getUser(token);

  if (authError || !authData.user) {
    return json({ error: "Invalid session." }, 401);
  }

  const callerId = authData.user.id;

  const { data: caller, error: callerError } = await admin
    .from("profiles")
    .select("id,role,approval_status")
    .eq("id", callerId)
    .single();

  if (callerError || !caller) {
    return json({ error: "Profile not found." }, 403);
  }

  const isAdmin =
    caller.role === "admin" &&
    caller.approval_status === "approved";

  const isTeacher =
    caller.role === "teacher" &&
    caller.approval_status === "approved";

  const isApprovedStudent =
    caller.role === "student" &&
    caller.approval_status === "approved";

  const isStudent = caller.role === "student";

  // --------------------------------------------------
  // 3. CREATE COURSE PAYMENT REQUEST
  // Registration payment must already be approved.
  // --------------------------------------------------

  if (action === "create_payment") {
    if (!isApprovedStudent) {
      return json({
        error: "Your registration must be approved before course payment.",
      }, 403);
    }

    const purpose = String(body.purpose || "");
    const course_id = body.course_id
      ? String(body.course_id)
      : null;

    if (purpose !== "course" || !course_id) {
      return json({ error: "Invalid course payment request." }, 400);
    }

    const { data: registration } = await admin
      .from("student_payments")
      .select("id")
      .eq("student_id", callerId)
      .eq("purpose", "registration")
      .eq("status", "approved")
      .maybeSingle();

    if (!registration) {
      return json({
        error: "Registration payment has not been approved.",
      }, 403);
    }

    // Load the course with the service-role client. maybeSingle() lets us
    // distinguish a missing course from a database/query error.
    const { data: course, error: courseError } = await admin
      .from("courses")
      .select("id,name,fee,active")
      .eq("id", course_id)
      .maybeSingle();

    if (courseError) {
      console.error("CREATE PAYMENT COURSE QUERY ERROR:", {
        course_id,
        code: courseError.code,
        message: courseError.message,
        details: courseError.details,
        hint: courseError.hint,
      });

      return json({
        error: "Course database query failed.",
        details: courseError.message,
        hint: "Check that SUPABASE_SERVICE_ROLE_KEY in the manage-user Edge Function is the project's real service_role key, then redeploy the function.",
      }, 500);
    }

    if (!course) {
      console.error("CREATE PAYMENT COURSE NOT FOUND:", { course_id });
      return json({
        error: "Course ID not found.",
        course_id,
      }, 404);
    }

    if (course.active !== true) {
      return json({
        error: "This course is currently inactive.",
      }, 400);
    }

    const amount = Number(course.fee);

    if (!Number.isFinite(amount) || amount <= 0) {
      return json({
        error: "Course fee is not configured by the admin. Set a fee greater than ₹0 for this course, then try again.",
      }, 400);
    }

    const { data: existing } = await admin
      .from("course_enrollments")
      .select("id,status")
      .eq("student_id", callerId)
      .eq("course_id", course_id)
      .maybeSingle();

    if (existing) {
      return json({
        error: "You have already applied for this course.",
      }, 409);
    }

    // Reuse an existing pending payment instead of creating a duplicate.
    // If the student has already submitted the proof, the frontend will show
    // the Under Review state; otherwise it will reopen the existing upload form.
    const { data: pendingPayment, error: pendingPaymentError } = await admin
      .from("student_payments")
      .select("id,amount,utr_number,screenshot_path,submitted_at,status")
      .eq("student_id", callerId)
      .eq("course_id", course_id)
      .eq("purpose", "course")
      .eq("status", "pending")
      .order("submitted_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pendingPaymentError) {
      return json({
        error: "Could not check existing course payment.",
        details: pendingPaymentError.message,
      }, 500);
    }

    if (pendingPayment) {
      return json({
        message: pendingPayment.screenshot_path
          ? "Your course payment proof is already submitted and is under admin review."
          : "A pending course payment was found. Complete the payment and upload proof.",
        payment_id: pendingPayment.id,
        amount: pendingPayment.amount,
        course_name: course.name,
        already_pending: true,
        proof_submitted: Boolean(pendingPayment.screenshot_path && pendingPayment.utr_number),
        status: pendingPayment.status,
      });
    }

    const { data: payment, error: paymentError } = await admin
      .from("student_payments")
      .insert({
        student_id: callerId,
        purpose: "course",
        course_id,
        amount,
        status: "pending",
      })
      .select("id,amount")
      .single();

    if (paymentError || !payment) {
      return json({
        error: paymentError?.message || "Payment request failed.",
      }, 400);
    }

    return json({
      message: "Course payment request created.",
      payment_id: payment.id,
      amount: payment.amount,
      course_name: course.name,
    });
  }

  // --------------------------------------------------
  // 4. SUBMIT PAYMENT SCREENSHOT AND UTR
  // --------------------------------------------------

  if (action === "submit_payment_proof") {
    if (!isStudent) {
      return json({ error: "Student account required." }, 403);
    }

    const payment_id = String(body.payment_id || "");
    const screenshot_path = String(body.screenshot_path || "");
    const utr_number = String(body.utr_number || "").trim();

    if (!payment_id || !screenshot_path || !utr_number) {
      return json({
        error: "Payment ID, screenshot and UTR are required.",
      }, 400);
    }

    if (
      !screenshot_path.startsWith(`${callerId}/`) ||
      screenshot_path.includes("..")
    ) {
      return json({ error: "Invalid screenshot path." }, 403);
    }

    const { data: payment, error: paymentError } = await admin
      .from("student_payments")
      .select("id,student_id,status")
      .eq("id", payment_id)
      .eq("student_id", callerId)
      .single();

    if (
      paymentError ||
      !payment ||
      payment.status !== "pending"
    ) {
      return json({
        error: "Pending payment request not found.",
      }, 404);
    }

    // Verify that the object exists in the private bucket.
    const folder = callerId;
    const fileName = screenshot_path.slice(folder.length + 1);

    const { data: files, error: storageError } = await admin.storage
      .from("payment-proofs")
      .list(folder, { search: fileName });

    if (storageError) {
      return json({ error: storageError.message }, 400);
    }

    if (!files?.some((file) => file.name === fileName)) {
      return json({
        error: "Uploaded screenshot not found.",
      }, 400);
    }

    const { error: updateError } = await admin
      .from("student_payments")
      .update({
        screenshot_path,
        utr_number,
        submitted_at: nowISO(),
        screenshot_expires_at:
          new Date(Date.now() + 7 * 86400000).toISOString(),
        screenshot_deleted_at: null,
      })
      .eq("id", payment_id)
      .eq("student_id", callerId)
      .eq("status", "pending");

    if (updateError) {
      return json({ error: updateError.message }, 400);
    }

    return json({
      message: "Payment proof submitted. Please wait up to 48 hours for admin review.",
    });
  }

  // --------------------------------------------------
  // 5. ADMIN PAYMENT REVIEW
  // --------------------------------------------------

  if (action === "review_payment") {
    if (!isAdmin) {
      return json({
        error: "Only approved admin can review payments.",
      }, 403);
    }

    const payment_id = String(body.payment_id || "");
    const decision = String(body.decision || "");
    const rejection_reason =
      String(body.rejection_reason || "").trim();

    if (
      !payment_id ||
      !["approved", "rejected"].includes(decision)
    ) {
      return json({ error: "Invalid payment review." }, 400);
    }

    if (decision === "rejected" && rejection_reason.length < 3) {
      return json({ error: "A rejection reason of at least 3 characters is required." }, 400);
    }

    const { data: payment, error: paymentError } = await admin
      .from("student_payments")
      .select("*")
      .eq("id", payment_id)
      .single();

    if (paymentError || !payment) {
      return json({ error: "Payment not found." }, 404);
    }

    if (
      payment.status !== "pending" ||
      !payment.screenshot_path ||
      !payment.utr_number
    ) {
      return json({
        error: "Payment is incomplete or already reviewed.",
      }, 409);
    }

    // Confirm the screenshot still exists before approval.
    const { data: signedFile, error: signedError } = await admin.storage
      .from("payment-proofs")
      .createSignedUrl(payment.screenshot_path, 60);

    if (signedError || !signedFile?.signedUrl) {
      return json({
        error: "Payment screenshot is unavailable. Ask student to upload again.",
      }, 400);
    }

    const now = nowISO();

    // Registration payment approval.
    if (payment.purpose === "registration" && decision === "approved") {
      const { data: request, error: requestError } = await admin
        .from("student_admission_requests")
        .select("student_id,batch_id,status")
        .eq("student_id", payment.student_id)
        .single();

      if (requestError || !request || request.status !== "pending") {
        return json({
          error: "Pending admission request not found.",
        }, 404);
      }

      const { error: enrollError } = await admin
        .from("enrollments")
        .upsert(
          {
            student_id: payment.student_id,
            batch_id: request.batch_id,
          },
          { onConflict: "student_id,batch_id" },
        );

      if (enrollError) {
        return json({ error: enrollError.message }, 400);
      }

      const { error: profileError } = await admin
        .from("profiles")
        .update({
          approval_status: "approved",
          approved_by: callerId,
          approved_at: now,
        })
        .eq("id", payment.student_id)
        .eq("role", "student");

      if (profileError) {
        return json({ error: profileError.message }, 400);
      }

      const { error: admissionError } = await admin
        .from("student_admission_requests")
        .update({
          status: "approved",
          reviewed_by: callerId,
          reviewed_at: now,
        })
        .eq("student_id", payment.student_id);

      if (admissionError) {
        return json({ error: admissionError.message }, 400);
      }
    }

    // Course payment approval.
    if (payment.purpose === "course" && decision === "approved") {
      const { data: registration } = await admin
        .from("student_payments")
        .select("id")
        .eq("student_id", payment.student_id)
        .eq("purpose", "registration")
        .eq("status", "approved")
        .maybeSingle();

      if (!registration) {
        return json({
          error: "Student registration is not approved.",
        }, 403);
      }

      const { data: enrollment, error: enrollmentError } = await admin
        .from("course_enrollments")
        .select("id,status")
        .eq("student_id", payment.student_id)
        .eq("course_id", payment.course_id)
        .maybeSingle();

      if (enrollmentError) {
        return json({ error: enrollmentError.message }, 400);
      }

      if (enrollment) {
        return json({
          error: "Course application already exists. Review it separately.",
        }, 409);
      }

      const { error: insertError } = await admin
        .from("course_enrollments")
        .insert({
          student_id: payment.student_id,
          course_id: payment.course_id,
          status: "approved",
        });

      if (insertError) {
        return json({ error: insertError.message }, 400);
      }
    }

    // Mark payment only after the related approval operations.
    const { data: updated, error: updateError } = await admin
      .from("student_payments")
      .update({
        status: decision,
        reviewed_at: now,
        reviewed_by: callerId,
        rejection_reason: decision === "rejected" ? rejection_reason : null,
        refund_status: "not_required",
        refund_qr_path: null,
        refund_requested_at: null,
        refund_returned_at: null,
        refund_processed_by: null,
      })
      .eq("id", payment_id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (updateError || !updated) {
      return json({
        error: updateError?.message || "Payment status was changed already.",
      }, 409);
    }

    if (decision === "rejected" && payment.purpose === "registration") {
      await admin.from("student_admission_requests")
        .update({
          status: "rejected",
          reviewed_by: callerId,
          reviewed_at: now,
        })
        .eq("student_id", payment.student_id);
    }

    return json({
      message: `Payment ${decision} successfully.`,
    });
  }

  // --------------------------------------------------
  // STUDENT REFUND QR SUBMISSION (registration or course payment)
  // --------------------------------------------------
  if (action === "submit_refund_qr") {
    if (!isStudent || caller.approval_status === "rejected") {
      // A rejected registration profile must still be able to submit a refund QR.
      // The profile's rejected status is expected here; role is the key check.
      if (caller.role !== "student") return json({ error: "Student account required." }, 403);
    }
    const payment_id = String(body.payment_id || "");
    const refund_qr_path = String(body.refund_qr_path || "");
    if (!payment_id || !refund_qr_path) return json({ error: "Payment and refund QR are required." }, 400);
    const expectedPrefix = `${callerId}/${payment_id}/`;
    if (
      !refund_qr_path.startsWith(expectedPrefix) ||
      refund_qr_path.includes("..") ||
      refund_qr_path.includes("\\")
    ) {
      return json({ error: "Invalid refund QR path." }, 403);
    }
    const { data: payment, error: paymentError } = await admin.from("student_payments")
      .select("id,student_id,status,refund_status,purpose,course_id,amount")
      .eq("id", payment_id).eq("student_id", callerId).maybeSingle();
    if (paymentError || !payment || payment.status !== "rejected") {
      return json({ error: "Rejected payment not found." }, 404);
    }
    if (payment.refund_status === "returned") return json({ error: "This exact payment has already been refunded." }, 409);
    if (payment.refund_status === "requested") return json({ error: "A refund QR has already been submitted for this exact payment. Please wait for Admin processing." }, 409);
    if (!["registration","course"].includes(payment.purpose)) return json({ error: "This payment type is not refundable." }, 400);
    const folder = `${callerId}/${payment_id}`;
    const fileName = refund_qr_path.slice(folder.length + 1);
    const { data: files, error: storageError } = await admin.storage
      .from("refund-proofs")
      .list(folder, { search: fileName, limit: 100 });
    if (storageError) return json({ error: storageError.message }, 400);
    if (!files?.some((file:any) => file.name === fileName)) {
      return json({ error: "Uploaded refund QR was not found in this payment's folder." }, 400);
    }
    const { error: updateError } = await admin.from("student_payments").update({
      refund_qr_path,
      refund_status: "requested",
      refund_requested_at: nowISO(),
      refund_returned_at: null,
      refund_processed_by: null
    }).eq("id", payment_id).eq("student_id", callerId).eq("status", "rejected");
    if (updateError) return json({ error: updateError.message }, 400);
    return json({
      message: `Refund QR submitted for ${payment.purpose === "registration" ? "registration fee" : "the rejected course payment"} only (₹${Number(payment.amount).toFixed(2)}).`,
      payment_id: payment.id, purpose: payment.purpose, course_id: payment.course_id, amount: payment.amount
    });
  }

  // --------------------------------------------------
  // ADMIN CONFIRMS THAT A REJECTED PAYMENT WAS REFUNDED
  // --------------------------------------------------
  if (action === "mark_refund_returned") {
    if (!isAdmin) return json({ error: "Only an approved admin can confirm a refund." }, 403);
    const payment_id = String(body.payment_id || "");
    if (!payment_id) return json({ error: "Payment ID is required." }, 400);
    const { data: payment, error: paymentError } = await admin.from("student_payments")
      .select("id,status,refund_status,refund_qr_path,purpose,course_id,amount")
      .eq("id", payment_id).maybeSingle();
    if (paymentError || !payment || payment.status !== "rejected") return json({ error: "Rejected payment not found." }, 404);
    if (!payment.refund_qr_path || payment.refund_status !== "requested") {
      return json({ error: "Student has not submitted a refund QR yet." }, 409);
    }
    const { error: updateError } = await admin.from("student_payments").update({
      refund_status: "returned",
      refund_returned_at: nowISO(),
      refund_processed_by: callerId
    }).eq("id", payment_id).eq("status", "rejected").eq("refund_status", "requested");
    if (updateError) return json({ error: updateError.message }, 400);
    return json({
      message: `Refund marked as returned for ${payment.purpose === "registration" ? "registration fee" : "course payment"} (₹${Number(payment.amount).toFixed(2)}).`,
      payment_id: payment.id, purpose: payment.purpose, course_id: payment.course_id, amount: payment.amount
    });
  }

  // --------------------------------------------------
  // 6. CREATE STUDENT / TEACHER ACCOUNT
  // Existing staff functionality retained.
  // --------------------------------------------------

  if (action === "create_user") {
    if (!isAdmin && !isTeacher) {
      return json({ error: "Approved staff account required." }, 403);
    }

    const role = String(body.role || "");

    const allowed = isAdmin
      ? ["student", "teacher"]
      : ["student"];

    if (!allowed.includes(role)) {
      return json({
        error: "You are not allowed to create this role.",
      }, 403);
    }

    const full_name = String(body.full_name || "").trim();
    const address = String(body.address || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    const batch_ids = Array.isArray(body.batch_ids)
      ? [...new Set(body.batch_ids.map(String))]
      : [];

    if (
      !full_name ||
      !address ||
      !email ||
      password.length < 8 ||
      batch_ids.length === 0
    ) {
      return json({
        error: "All fields and at least one batch are required.",
      }, 400);
    }

    const { data: validBatches, error: batchError } = await admin
      .from("batches")
      .select("id")
      .in("id", batch_ids)
      .eq("active", true);

    if (batchError) return json({ error: batchError.message }, 500);

    if ((validBatches || []).length !== batch_ids.length) {
      return json({
        error: "One or more selected batches are unavailable.",
      }, 400);
    }

    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (createError || !created.user) {
      return json({
        error: createError?.message || "Could not create account.",
      }, 400);
    }

    const studentOrTeacherId = created.user.id;

    const { error: profileError } = await admin
      .from("profiles")
      .insert({
        id: studentOrTeacherId,
        full_name,
        address,
        role,
        // Teacher accounts are created as approved and do not pay registration fees.
        // Student accounts remain pending until their ₹50 registration payment is approved.
        approval_status: role === "teacher" ? "approved" : "pending",
        created_by: callerId,
      });

    if (profileError) {
      await admin.auth.admin.deleteUser(studentOrTeacherId);
      return json({ error: profileError.message }, 400);
    }

    if (role === "teacher") {
      const teacherLinks = batch_ids.map((batch_id: string) => ({
        teacher_id: studentOrTeacherId, batch_id, created_by: callerId,
      }));
      const { error: relationError } = await admin.from("teacher_batches").insert(teacherLinks);
      if (relationError) {
        await admin.from("profiles").delete().eq("id", studentOrTeacherId);
        await admin.auth.admin.deleteUser(studentOrTeacherId);
        return json({ error: relationError.message }, 400);
      }
      return json({ message: "Teacher account created successfully. No registration fee is required." });
    }

    if (role === "teacher") {
      return json({
        message: "Teacher account created and approved. No registration fee is required.",
        user_id: studentOrTeacherId,
        amount: 0
      });
    }

    // Staff-created students follow the standard ₹50 registration approval flow.
    const { error: requestError } = await admin.from("student_admission_requests").insert({
      student_id: studentOrTeacherId, batch_id: batch_ids[0], status: "pending",
    });
    if (requestError) {
      await admin.from("profiles").delete().eq("id", studentOrTeacherId);
      await admin.auth.admin.deleteUser(studentOrTeacherId);
      return json({ error: requestError.message }, 400);
    }
    const { data: registrationPayment, error: registrationPaymentError } = await admin
      .from("student_payments").insert({
        student_id: studentOrTeacherId, purpose: "registration", course_id: null,
        amount: 50, status: "pending",
      }).select("id").single();
    if (registrationPaymentError || !registrationPayment) {
      await admin.from("student_admission_requests").delete().eq("student_id", studentOrTeacherId);
      await admin.from("profiles").delete().eq("id", studentOrTeacherId);
      await admin.auth.admin.deleteUser(studentOrTeacherId);
      return json({ error: registrationPaymentError?.message || "Could not create registration payment." }, 400);
    }
    return json({
      message: "Student account created. The student must pay the ₹50 registration fee and upload proof before admission approval.",
      payment_id: registrationPayment.id,
      amount: 50,
    });
  }

  // --------------------------------------------------
  // 7. LEGACY REGISTRATION REVIEW DISABLED
  // Payment approval must be used instead.
  // --------------------------------------------------

  if (action === "review_registration") {
    if (!isAdmin) {
      return json({ error: "Only admin can review registrations." }, 403);
    }

    return json({
      error: "Use review_payment to approve or reject registration payments.",
    }, 400);
  }

  return json({ error: "Unknown action." }, 400);
});
