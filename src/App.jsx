import React, { useEffect, useState, useCallback } from "react";
import { createClient } from "@supabase/supabase-js";
import "./style.css";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const sb = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [statusLookup, setStatusLookup] = useState({ email:"", full_name:"" });
  const [statusResult, setStatusResult] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);
  const [tab, setTab] = useState("Overview");
  const [msg, setMsg] = useState("");
  const [admissionMsg, setAdmissionMsg] = useState("");
  const [admissionSuccess, setAdmissionSuccess] = useState(false);
  const [publicBatchError, setPublicBatchError] = useState("");
  const [loading, setLoading] = useState(false);
  const [batches, setBatches] = useState([]);
  const [publicBatches, setPublicBatches] = useState([]);
  const [allStudents, setAllStudents] = useState([]);
  const [teacherCards, setTeacherCards] = useState([]);
  const [teachersBusy, setTeachersBusy] = useState(false);
  const [expandedTeacherId, setExpandedTeacherId] = useState(null);
  const [students, setStudents] = useState([]);
  const [pending, setPending] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState("");
  const [classDate, setClassDate] = useState(today);
  const [attendance, setAttendance] = useState({});
  const [liveClock, setLiveClock] = useState(new Date());

  const [newName, setNewName] = useState("");
  const [subject, setSubject] = useState("");
  const [days, setDays] = useState("Mon, Wed, Fri");
  const [startTime, setStartTime] = useState("19:00");
  const [endTime, setEndTime] = useState("20:00");
  const [editingBatchId, setEditingBatchId] = useState(null);
  const [showArchivedBatches, setShowArchivedBatches] = useState(false);
  const [archivedBatches, setArchivedBatches] = useState([]);
  const [showArchivedCourses, setShowArchivedCourses] = useState(false);
  const [rejectionTarget, setRejectionTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [batchStudents, setBatchStudents] = useState([]);
  const [batchStudentsTarget, setBatchStudentsTarget] = useState(null);
  const [batchStudentsBusy, setBatchStudentsBusy] = useState(false);

  const [reg, setReg] = useState({ full_name:"", address:"", email:"", password:"", batch_id:"" });
  const [userForm, setUserForm] = useState({ role:"student", full_name:"", address:"", email:"", password:"", batch_ids:[] });
  const [editingStudent, setEditingStudent] = useState(null);
  const [editForm, setEditForm] = useState({ full_name:"", address:"" });
  const [transferStudent, setTransferStudent] = useState(null);
  const [transferBatch, setTransferBatch] = useState("");
  const [leaveStudent, setLeaveStudent] = useState(null);
  const [leaveBatch, setLeaveBatch] = useState("");
  const [studentBatchMap, setStudentBatchMap] = useState({});
  const [photoBusy, setPhotoBusy] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [courses, setCourses] = useState([]);
  const [myCourses, setMyCourses] = useState([]);
  const [courseApplications, setCourseApplications] = useState([]);
  const [courseBatchAssignments, setCourseBatchAssignments] = useState({});
  const [selectedCourseBatchIds, setSelectedCourseBatchIds] = useState([]);
  const [studentJoinedCourseIds, setStudentJoinedCourseIds] = useState([]);
  const [joiningCourseId, setJoiningCourseId] = useState(null);
  const [courseDetailsTarget, setCourseDetailsTarget] = useState(null);
  const [notices, setNotices] = useState([]);
  const [courseForm, setCourseForm] = useState({ id:null, name:"", description:"", class_days:"Mon, Tue, Wed, Sat", start_time:"18:00", end_time:"20:00", fee:"0", subjects:"Mathematics|Mon\nReasoning|Tue\nEnglish|Wed\nGK & GS|Sat" });
  const [noticeForm, setNoticeForm] = useState({ id:null, title:"", body:"", notice_type:"admission", course_id:"", apply_enabled:false, published:true });
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentFile, setPaymentFile] = useState(null);
  const [paymentUtr, setPaymentUtr] = useState("");
  const [myPendingPayment, setMyPendingPayment] = useState(null);
  const [myRejectedPayments, setMyRejectedPayments] = useState([]);
  const [adminPayments, setAdminPayments] = useState([]);
  const [rejectedPayments, setRejectedPayments] = useState([]);
  const [returnedPayments, setReturnedPayments] = useState([]);
  const [refundQrUrls, setRefundQrUrls] = useState({});
  const [refundFile, setRefundFile] = useState(null);
  const [refundBusy, setRefundBusy] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentProofUrls, setPaymentProofUrls] = useState({});

  useEffect(() => {
    const timer = setInterval(() => setLiveClock(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (tab !== "Teachers" || profile?.role !== "admin" || !sb) return;
    let cancelled = false;
    (async () => {
      setTeachersBusy(true);
      const { data: teacherRows, error: teacherError } = await sb
        .from("profiles")
        .select("id,full_name,address,photo_url,approval_status,mobile,roll_no")
        .eq("role", "teacher")
        .order("full_name");
      if (teacherError) {
        if (!cancelled) setMsg("Teacher list error: " + teacherError.message);
        if (!cancelled) setTeachersBusy(false);
        return;
      }
      const teachers = teacherRows || [];
      const teacherIds = teachers.map(t => t.id);
      let assignments = [];
      if (teacherIds.length) {
        const { data, error } = await sb.from("teacher_batches")
          .select("teacher_id,batch_id").in("teacher_id", teacherIds);
        if (error) {
          if (!cancelled) setMsg("Teacher batch assignment error: " + error.message);
          if (!cancelled) setTeachersBusy(false);
          return;
        }
        assignments = data || [];
      }
      const batchIds = [...new Set(assignments.map(a => a.batch_id))];
      let batchRows = [];
      if (batchIds.length) {
        const { data, error } = await sb.from("batches")
          .select("id,name,subject,class_days,start_time,end_time,active,archived_at")
          .in("id", batchIds);
        if (error) {
          if (!cancelled) setMsg("Assigned batch details error: " + error.message);
          if (!cancelled) setTeachersBusy(false);
          return;
        }
        batchRows = data || [];
      }
      const counts = {};
      if (batchIds.length) {
        const { data, error } = await sb.from("enrollments").select("batch_id,student_id").in("batch_id", batchIds);
        if (error) {
          if (!cancelled) setMsg("Batch student count error: " + error.message);
          if (!cancelled) setTeachersBusy(false);
          return;
        }
        (data || []).forEach(row => { counts[row.batch_id] = (counts[row.batch_id] || 0) + 1; });
      }
      const byId = Object.fromEntries(batchRows.map(b => [b.id, b]));
      const result = teachers.map(teacher => ({
        ...teacher,
        batches: assignments.filter(a => a.teacher_id === teacher.id)
          .map(a => byId[a.batch_id]).filter(Boolean)
          .map(batch => ({ ...batch, student_count: counts[batch.id] || 0 }))
      }));
      if (!cancelled) setTeacherCards(result);
      if (!cancelled) setTeachersBusy(false);
    })();
    return () => { cancelled = true; };
  }, [tab, profile]);

  useEffect(() => {
    const query = studentSearch.trim().toLowerCase();
    if (!query || tab !== "Students") return;
    const match = allStudents.find(student => String(student.roll_no || "").trim().toLowerCase() === query);
    if (match) {
      document.getElementById(`student-card-${match.id}`)?.scrollIntoView({ behavior:"smooth", block:"nearest" });
    }
  }, [studentSearch, allStudents, tab]);

  const invoke = async (body) => {
    const { data, error } = await sb.functions.invoke("manage-user", { body });
    if (error) {
      let message = error.message || "Edge Function request failed";
      try {
        const response = error.context;
        if (response && typeof response.clone === "function") {
          const details = await response.clone().json();
          message = details.error || details.message || message;
        }
      } catch {
        // Keep the original Supabase error message.
      }
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  };

  const loadProfile = useCallback(async (userId) => {
    const { data, error } = await sb.from("profiles")
      .select("id,full_name,role,approval_status,address,roll_no").eq("id", userId).single();
    if (error || !data) {
      setProfile(null);
      setMsg("Profile load error: " + (error?.message || "Profile not found"));
      return;
    }
    if (data.approval_status === "rejected") {
      setProfile(data);
      setMsg("Your admission request was rejected. Please contact the academy.");
      return;
    }
    // Pending students must remain signed in so they can upload their registration payment proof.
    setProfile(data);
    setMsg("");
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    let visible = [];
    if (profile.role === "admin") {
      const { data, error } = await sb.from("batches").select("*").eq("active", true).order("name");
      if (error) { setMsg("Batch load error: " + error.message); setLoading(false); return; }
      visible = data || [];
    } else if (profile.role === "teacher") {
      // Teachers should only see batches explicitly assigned to them.
      const { data: assignedRows, error: assignedError } = await sb
        .from("teacher_batches").select("batch_id").eq("teacher_id", profile.id);
      if (assignedError) {
        setMsg("Assigned batch load error: " + assignedError.message);
        setLoading(false);
        return;
      }
      const assignedIds = (assignedRows || []).map(row => row.batch_id);
      if (assignedIds.length) {
        const { data, error } = await sb.from("batches")
          .select("*").in("id", assignedIds).eq("active", true).order("name");
        if (error) {
          setMsg("Batch load error: " + error.message);
          setLoading(false);
          return;
        }
        visible = data || [];
      } else {
        visible = [];
      }
    } else {
      const { data: enrolled, error } = await sb.from("enrollments").select("batch_id").eq("student_id", profile.id);
      if (error) { setMsg("Enrollment load error: " + error.message); setLoading(false); return; }
      const ids = (enrolled || []).map(x => x.batch_id);
      if (ids.length) {
        const { data, error: batchError } = await sb.from("batches").select("*").in("id", ids).order("name");
        if (batchError) { setMsg(batchError.message); setLoading(false); return; }
        visible = data || [];
      }
    }
    setBatches(visible);
    setSelectedBatch(old => visible.some(x => x.id === old) ? old : (visible[0]?.id || ""));

    if (profile.role === "teacher") {
      const assignedIds = visible.map(batch => batch.id);
      if (assignedIds.length) {
        const { data: enrolledRows } = await sb.from("enrollments").select("student_id").in("batch_id", assignedIds);
        const studentIds = [...new Set((enrolledRows || []).map(x => x.student_id))];
        if (studentIds.length) {
          const { data: teacherStudents } = await sb.from("profiles").select("id,full_name,address,approval_status,photo_url,roll_no").in("id", studentIds).order("full_name");
          setAllStudents(teacherStudents || []);
          const { data: teacherEnrollments } = await sb.from("enrollments").select("student_id,batch_id").in("student_id", studentIds).in("batch_id", assignedIds);
          const batchNames = Object.fromEntries(visible.map(batch => [batch.id, batch.name]));
          const map = {};
          (teacherEnrollments || []).forEach(row => { (map[row.student_id] ||= []).push(batchNames[row.batch_id] || "Batch"); });
          setStudentBatchMap(map);
        } else { setAllStudents([]); setStudentBatchMap({}); }
      } else setAllStudents([]);
    }
    if (profile.role === "admin") {
      const { data, error } = await sb.from("profiles").select("id,full_name,address,approval_status,photo_url,roll_no")
        .eq("role", "student").order("full_name");
      if (error) setMsg("Student list error: " + error.message);
      else setAllStudents(data || []);
      const studentIds = (data || []).map(student => student.id);
      if (studentIds.length) {
        const { data: enrollmentRows, error: enrollmentError } = await sb.from("enrollments")
          .select("student_id,batch_id").in("student_id", studentIds);
        if (enrollmentError) setMsg("Student batch load error: " + enrollmentError.message);
        const batchIds = [...new Set((enrollmentRows || []).map(row => row.batch_id))];
        const { data: batchRows } = batchIds.length
          ? await sb.from("batches").select("id,name").in("id", batchIds)
          : { data: [] };
        const batchNames = Object.fromEntries((batchRows || []).map(batch => [batch.id, batch.name]));
        const map = {};
        (enrollmentRows || []).forEach(row => {
          (map[row.student_id] ||= []).push(batchNames[row.batch_id] || "Batch");
        });
        setStudentBatchMap(map);
      } else setStudentBatchMap({});
      const { data: requests, error: requestError } = await sb.from("student_admission_requests")
        .select("student_id,batch_id,status,created_at")
        .eq("status", "pending").order("created_at", { ascending: true });
      if (requestError) setMsg("Admission requests: " + requestError.message);
      else {
        const requestIds = (requests || []).map(r => r.student_id);
        const { data: requestProfiles } = requestIds.length
          ? await sb.from("profiles").select("id,full_name,address").in("id", requestIds)
          : { data: [] };
        const byId = Object.fromEntries((requestProfiles || []).map(x => [x.id, x]));
        setPending((requests || []).map(r => ({ ...r, profiles: byId[r.student_id] || null })));
      }
    }
    setLoading(false);
  }, [profile]);

  const loadCourses = useCallback(async () => {
    if (!profile) return;
    // Pending/rejected students must not query course_enrollments.
    // This prevents RLS 401 errors and keeps LMS data hidden until approval.
    if (profile.role === "student" && profile.approval_status !== "approved") {
      setCourses([]);
      setMyCourses([]);
      setCourseApplications([]);
      setStudentJoinedCourseIds([]);
      return;
    }
    let courseQuery = sb.from("courses").select("id,name,description,class_days,start_time,end_time,active,fee,archived_at").order("name");
    if (profile.role !== "admin") courseQuery = courseQuery.eq("active", true);
    const { data: courseRows, error: courseError } = await courseQuery;
    if (courseError) { setMsg("Course load error: " + courseError.message); return; }
    const ids = (courseRows || []).map(c => c.id);
    const { data: courseBatchRows, error: courseBatchError } = ids.length
      ? await sb.from("course_batches").select("course_id,batch_id").in("course_id", ids)
      : { data: [], error: null };
    if (courseBatchError) { setMsg("Course batch assignment load error: " + courseBatchError.message); return; }
    const batchIds = [...new Set((courseBatchRows || []).map(row => row.batch_id))];
    const { data: assignedBatchRows, error: assignedBatchError } = batchIds.length
      ? await sb.from("batches").select("id,name,subject,class_days,start_time,end_time,active").in("id", batchIds)
      : { data: [], error: null };
    if (assignedBatchError) { setMsg("Assigned course batches load error: " + assignedBatchError.message); return; }
    const batchById = Object.fromEntries((assignedBatchRows || []).map(batch => [batch.id, batch]));
    const courseBatchMap = {};
    (courseBatchRows || []).forEach(row => { if (batchById[row.batch_id]) (courseBatchMap[row.course_id] ||= []).push(batchById[row.batch_id]); });
    setCourseBatchAssignments(courseBatchMap);
    const { data: subjectRows, error: subjectError } = ids.length
      ? await sb.from("course_subjects").select("id,course_id,subject_name,class_day,sort_order").in("course_id", ids).order("sort_order")
      : { data: [], error: null };
    if (subjectError) { setMsg("Course subject load error: " + subjectError.message); return; }
    const subjectMap = {};
    (subjectRows || []).forEach(row => { (subjectMap[row.course_id] ||= []).push(row); });
    const fullCoursesBase = (courseRows || []).map(c => ({ ...c, subjects: subjectMap[c.id] || [] }));
    const { data: enrollmentCounts, error: countError } = ids.length
      ? await sb.from("course_enrollments").select("course_id").eq("status", "approved").in("course_id", ids)
      : { data: [], error: null };
    if (countError) { setMsg("Course student count load error: " + countError.message); return; }
    const countMap = {};
    (enrollmentCounts || []).forEach(row => { countMap[row.course_id] = (countMap[row.course_id] || 0) + 1; });
    const fullCourses = fullCoursesBase.map(c => ({ ...c, enrolled_count: countMap[c.id] || 0, assigned_batches: courseBatchMap[c.id] || [] }));
    setCourses(fullCourses);
    const byCourse = Object.fromEntries(fullCourses.map(c => [c.id, c]));

    if (profile.role === "student") {
      const { data: enrollments, error: enrollmentError } = await sb.from("course_enrollments")
        .select("id,course_id,status,applied_at").eq("student_id", profile.id);
      if (enrollmentError) { setMsg("My course load error: " + enrollmentError.message); return; }
      setMyCourses((enrollments || []).map(e => ({ ...e, course: byCourse[e.course_id] || null })));
      const { data: batchEnrollments, error: batchEnrollmentError } = await sb.from("enrollments")
        .select("batch_id").eq("student_id", profile.id);
      if (batchEnrollmentError) { setMsg("Batch enrollment status load error: " + batchEnrollmentError.message); return; }
      const joinedBatchIds = new Set((batchEnrollments || []).map(row => row.batch_id));
      setStudentJoinedCourseIds(fullCourses.filter(course => (course.assigned_batches || []).length > 0 && course.assigned_batches.every(batch => joinedBatchIds.has(batch.id))).map(course => course.id));
    }
    if (profile.role === "admin") {
      const { data: requests, error: requestError } = await sb.from("course_enrollments")
        .select("id,student_id,course_id,status,applied_at").eq("status", "pending").order("applied_at", { ascending: true });
      if (requestError) { setMsg("Course applications load error: " + requestError.message); return; }
      const studentIds = [...new Set((requests || []).map(r => r.student_id))];
      const { data: people } = studentIds.length
        ? await sb.from("profiles").select("id,full_name,roll_no").in("id", studentIds)
        : { data: [] };
      const peopleMap = Object.fromEntries((people || []).map(p => [p.id, p]));
      setCourseApplications((requests || []).map(r => ({ ...r, student: peopleMap[r.student_id], course: byCourse[r.course_id] || null })));
    }
  }, [profile]);

  const loadNotices = useCallback(async () => {
    if (!profile) return;
    if (profile.role === "student" && profile.approval_status !== "approved") {
      setNotices([]);
      return;
    }
    let query = sb.from("notices").select("id,title,body,notice_type,course_id,apply_enabled,published,created_at").order("created_at", { ascending:false });
    if (profile.role !== "admin") query = query.eq("published", true);
    const { data, error } = await query;
    if (error) { setMsg("Notice load error: " + error.message); return; }
    const courseMap = Object.fromEntries(courses.map(course => [course.id, course]));
    setNotices((data || []).map(notice => ({ ...notice, course: courseMap[notice.course_id] || null })));
  }, [profile, courses]);

  async function saveCourse(e) {
    e.preventDefault();
    if (profile?.role !== "admin") return;
    setLoading(true); setMsg("");
    try {
      const payload = { name:courseForm.name.trim(), description:courseForm.description.trim(), class_days:courseForm.class_days.split(",").map(x=>x.trim()).filter(Boolean), start_time:courseForm.start_time, end_time:courseForm.end_time, fee:Number(courseForm.fee || 0), active:true, archived_at:null };
      let courseId = courseForm.id;
      if (courseId) {
        const { error } = await sb.from("courses").update(payload).eq("id", courseId);
        if (error) throw error;
      } else {
        const { data, error } = await sb.from("courses").insert(payload).select("id").single();
        if (error) throw error;
        courseId = data.id;
      }
      const subjectRows = courseForm.subjects.split("\n").map((line,index)=>line.split("|").map(x=>x.trim())).filter(parts=>parts[0] && parts[1]).map((parts,index)=>({course_id:courseId,subject_name:parts[0],class_day:parts[1],sort_order:index+1}));
      const { error: deleteSubjectsError } = await sb.from("course_subjects").delete().eq("course_id", courseId);
      if (deleteSubjectsError) throw deleteSubjectsError;
      if (subjectRows.length) { const { error } = await sb.from("course_subjects").insert(subjectRows); if (error) throw error; }
      const { error: clearBatchLinksError } = await sb.from("course_batches").delete().eq("course_id", courseId);
      if (clearBatchLinksError) throw clearBatchLinksError;
      if (selectedCourseBatchIds.length) {
        const links = selectedCourseBatchIds.map(batch_id => ({ course_id: courseId, batch_id }));
        const { error: linkError } = await sb.from("course_batches").insert(links);
        if (linkError) throw linkError;
      }
      setSelectedCourseBatchIds([]);
      setCourseForm({ id:null, name:"", description:"", class_days:"Mon, Tue, Wed, Sat", start_time:"18:00", end_time:"20:00", fee:"0", subjects:"Mathematics|Mon\nReasoning|Tue\nEnglish|Wed\nGK & GS|Sat" });
      setMsg("Course saved successfully.");
      await loadCourses();
    } catch (error) { setMsg("Course save failed: " + error.message); }
    finally { setLoading(false); }
  }

  async function deleteCourse(course) {
    if (profile?.role !== "admin") return;
    if (!window.confirm(`Archive course ${course.name}? It can be restored within 30 days.`)) return;
    setLoading(true);
    const result = await sb.from("courses").update({ active:false, archived_at:new Date().toISOString() }).eq("id", course.id);
    setLoading(false);
    if (result.error) { setMsg("Course archive failed: " + result.error.message); return; }
    setMsg(`${course.name} archived. It can be restored within 30 days.`);
    await loadCourses(); await loadNotices();
  }

  async function restoreArchivedCourse(course) {
    if (profile?.role !== "admin") return;
    setLoading(true);
    const result = await sb.from("courses").update({ active:true, archived_at:null }).eq("id", course.id);
    setLoading(false);
    if (result.error) { setMsg("Course restore failed: " + result.error.message); return; }
    setMsg(`${course.name} restored successfully.`);
    await loadCourses(); await loadNotices();
  }

  async function saveNotice(e) {
    e.preventDefault();
    if (profile?.role !== "admin") return;
    const courseId = noticeForm.course_id || null;
    const applyEnabled = Boolean(noticeForm.apply_enabled && courseId);
    if (noticeForm.notice_type === "admission" && !courseId) {
      setMsg("Please link a course to this admission notice before publishing.");
      return;
    }
    setLoading(true); setMsg("");
    const payload = {
      title: noticeForm.title.trim(),
      body: noticeForm.body.trim(),
      notice_type: noticeForm.notice_type,
      course_id: courseId,
      apply_enabled: applyEnabled,
      published: noticeForm.published
    };
    const result = noticeForm.id
      ? await sb.from("notices").update(payload).eq("id", noticeForm.id)
      : await sb.from("notices").insert(payload);
    setLoading(false);
    if (result.error) { setMsg("Notice save failed: " + result.error.message); return; }
    setNoticeForm({ id:null, title:"", body:"", notice_type:"admission", course_id:"", apply_enabled:false, published:true });
    setMsg("Notice published/saved successfully.");
    await loadNotices();
  }

  async function deleteNotice(notice) {
    if (profile?.role !== "admin") return;
    if (!window.confirm(`Delete notice: ${notice.title}?`)) return;
    setLoading(true);
    const { error } = await sb.from("notices").delete().eq("id", notice.id);
    setLoading(false);
    if (error) { setMsg("Notice delete failed: " + error.message); return; }
    setMsg("Notice deleted."); await loadNotices();
  }

  async function applyFromNotice(notice) {
    if (profile?.role !== "student" || !notice.course_id || !notice.apply_enabled) return;
    await applyForCourse(notice.course_id, notice.id);
  }

  async function applyForCourse(courseId, noticeId = null) {
    if (profile?.role !== "student" || profile.approval_status !== "approved") return;
    setLoading(true); setMsg("");
    try {
      const result = await invoke({ action:"create_payment", purpose:"course", course_id:courseId, notice_id:noticeId });
      const courseName = result.course_name || courses.find(c=>c.id===courseId)?.name || "Course";
      setTab("Payment");

      if (result.proof_submitted) {
        setPaymentTarget(null);
        setPaymentFile(null);
        setPaymentUtr("");
        await loadMyPendingPayment();
        setMsg(`${courseName}: your payment proof is already submitted and is Under Review.`);
      } else {
        setPaymentTarget({
          id:result.payment_id,
          amount:result.amount,
          purpose:"course",
          course_id:courseId,
          course_name:courseName
        });
        setPaymentFile(null);
        setPaymentUtr("");
        setMsg(result.already_pending
          ? `${courseName}: an unfinished payment request was found. Complete it below.`
          : "Course fee request created. Complete payment and upload proof.");
      }
    } catch (error) { setMsg("Course payment request failed: " + error.message); }
    finally { setLoading(false); }
  }

  async function joinAllCourseBatches(courseId) {
    if (profile?.role !== "student") return;
    const application = myCourses.find(item => item.course_id === courseId);
    if (!application || application.status !== "approved") {
      setMsg("Admin approval is required before joining course batches.");
      return;
    }
    const assigned = courses.find(course => course.id === courseId)?.assigned_batches || [];
    if (!assigned.length) {
      setMsg("No batches have been assigned to this course yet. Please contact the academy.");
      return;
    }
    setJoiningCourseId(courseId); setMsg("");
    const { data, error } = await sb.rpc("join_all_course_batches", { p_course_id: courseId });
    setJoiningCourseId(null);
    if (error) { setMsg("Could not join course batches: " + error.message); return; }
    setMsg(`Successfully joined ${data?.joined_count ?? assigned.length} course batch(es). Your classes will appear according to each batch timetable.`);
    await loadDashboard();
    await loadCourses();
  }

  async function reviewCourseApplication(applicationId, decision) {
    if (profile?.role !== "admin") return;
    setLoading(true);
    const { error } = await sb.from("course_enrollments").update({ status: decision, reviewed_by: profile.id, reviewed_at: new Date().toISOString() }).eq("id", applicationId);
    setLoading(false);
    if (error) { setMsg("Course application update failed: " + error.message); return; }
    setMsg("Course application " + decision + ".");
    await loadCourses();
  }

  const loadAttendance = useCallback(async () => {
    if (!profile || !selectedBatch || !["admin","teacher"].includes(profile.role)) {
      setStudents([]); setAttendance({}); return;
    }
    const { data: enrolled, error } = await sb.from("enrollments").select("student_id").eq("batch_id", selectedBatch);
    if (error) { setMsg("Enrollment error: " + error.message); return; }
    const ids = (enrolled || []).map(x => x.student_id);
    if (!ids.length) { setStudents([]); setAttendance({}); return; }
    const { data: people, error: peopleError } = await sb.from("profiles")
      .select("id,full_name").in("id", ids).order("full_name");
    if (peopleError) { setMsg("Student load error: " + peopleError.message); return; }
    setStudents(people || []);
    const { data: records, error: attendanceError } = await sb.from("attendance")
      .select("student_id,status").eq("batch_id", selectedBatch).eq("class_date", classDate);
    if (attendanceError) { setMsg("Attendance load error: " + attendanceError.message); return; }
    const map = {};
    (records || []).forEach(x => { map[x.student_id] = x.status; });
    setAttendance(map);
  }, [profile, selectedBatch, classDate]);

  const loadPublicBatches = useCallback(async () => {
    if (!sb) return;
    setPublicBatchError("");
    const { data, error } = await sb
      .from("batches")
      .select("id,name,subject")
      .eq("active", true)
      .eq("public_admission_enabled", true)
      .order("name");
    if (error) {
      setPublicBatches([]);
      setPublicBatchError(error.message);
      return;
    }
    setPublicBatches(data || []);
  }, []);

  useEffect(() => {
    loadPublicBatches();
  }, [loadPublicBatches]);
  useEffect(() => {
    if (!sb) return;
    let active = true;
    sb.auth.getSession().then(({ data }) => { if (active) setSession(data.session); });
    const { data: { subscription } } = sb.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (session?.user?.id) loadProfile(session.user.id);
    else { setProfile(null); setBatches([]); setAllStudents([]); setStudents([]); setPending([]); }
  }, [session, loadProfile]);
  useEffect(() => {
    if (profile && !(profile.role === "student" && profile.approval_status !== "approved")) loadDashboard();
    else if (profile?.role === "student") { setBatches([]); setAllStudents([]); setStudents([]); setPending([]); }
  }, [profile, loadDashboard]);
  useEffect(() => { if (profile && !(profile.role === "student" && profile.approval_status !== "approved")) loadCourses(); }, [profile, loadCourses]);
  useEffect(() => { if (profile && !(profile.role === "student" && profile.approval_status !== "approved")) loadNotices(); }, [profile, loadNotices]);
  useEffect(() => { if (profile && ["admin","teacher"].includes(profile.role)) loadAttendance(); }, [profile, selectedBatch, classDate, loadAttendance]);

  async function login(e) {
    e.preventDefault();
    setLoading(true);
    setMsg("");
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) setMsg(error.message);
    else setMsg("Login successful. Checking account approval...");
  }
  async function checkApplicationStatus(e) {
    e.preventDefault();
    setStatusBusy(true); setStatusError(""); setStatusResult(null);
    try {
      const result = await invoke({
        action:"check_status",
        email:statusLookup.email.trim().toLowerCase(),
        full_name:statusLookup.full_name.trim()
      });
      setStatusResult(result);
    } catch (err) {
      setStatusError(err.message || "Could not check status. Please try again.");
    } finally { setStatusBusy(false); }
  }

  async function logout() {
    await sb.auth.signOut();
    setSession(null); setProfile(null); setTab("Overview");
  }
  async function publicRegister(e) {
    e.preventDefault(); setLoading(true); setAdmissionMsg(""); setAdmissionSuccess(false);
    try {
      const result = await invoke({ action:"public_register", ...reg });
      // Sign in immediately so the new pending student can upload their proof.
      const { error: loginError } = await sb.auth.signInWithPassword({ email:reg.email.trim(), password:reg.password });
      if (loginError) throw new Error("Account created, but automatic sign-in failed. Please sign in using your new credentials. " + loginError.message);
      setPaymentTarget({ id:result.payment_id, amount:result.amount || 50, purpose:"registration", course_id:null, course_name:"Registration Fee" });
      setPaymentFile(null); setPaymentUtr("");
      setAdmissionSuccess(true);
      setAdmissionMsg("Your account has been created. Pay ₹50 and upload the payment screenshot with UTR to submit your admission request.");
      setMsg("");
      setReg({ full_name:"", address:"", email:"", password:"", batch_id:"" });
    } catch (err) {
      setAdmissionSuccess(false); setAdmissionMsg("Submission failed: " + (err.message || "Please try again."));
    } finally { setLoading(false); }
  }

  async function submitPaymentProof(e) {
    e.preventDefault();
    if (!paymentTarget?.id || !paymentFile || !paymentUtr.trim() || !session?.user?.id) {
      setMsg("Choose the payment screenshot and enter the UTR number."); return;
    }
    setPaymentBusy(true); setMsg("");
    try {
      if (!paymentFile.type.startsWith("image/")) throw new Error("Please upload an image screenshot.");
      if (paymentFile.size > 5 * 1024 * 1024) throw new Error("Screenshot must be 5 MB or smaller.");
      const path = `${session.user.id}/${paymentTarget.id}/${Date.now()}-${paymentFile.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
      const { error:uploadError } = await sb.storage.from("payment-proofs").upload(path, paymentFile, { upsert:false, contentType:paymentFile.type });
      if (uploadError) throw uploadError;
      try {
        await invoke({ action:"submit_payment_proof", payment_id:paymentTarget.id, screenshot_path:path, utr_number:paymentUtr.trim() });
      } catch (error) {
        await sb.storage.from("payment-proofs").remove([path]);
        throw error;
      }
      // The pending-payment status panel below already displays the 48-hour message.
      // Clear the transient message so the same confirmation is not shown twice.
      setMsg("");
      setPaymentTarget(null); setPaymentFile(null); setPaymentUtr("");
      await loadMyPendingPayment();
    } catch (error) { setMsg("Payment submission failed: " + error.message); }
    finally { setPaymentBusy(false); }
  }

  const loadMyPendingPayment = useCallback(async () => {
    if (!profile || profile.role !== "student") return;
    const { data, error } = await sb.from("student_payments")
      .select("id,purpose,course_id,amount,utr_number,status,submitted_at,rejection_reason,screenshot_path,refund_status,refund_qr_path,refund_requested_at,refund_returned_at")
      .eq("student_id",profile.id).in("status",["pending","rejected"]).order("submitted_at",{ascending:false});
    if (error) { setMsg("Payment status load failed: " + error.message); return; }
    const rows = data || [];
    const latest = rows[0] || null;
    setMyPendingPayment(latest);
    setMyRejectedPayments(rows.filter(row=>row.status==="rejected"));
    if (latest?.status === "pending" && !latest.screenshot_path) {
      setPaymentTarget({ id:latest.id, amount:latest.amount, purpose:latest.purpose, course_id:latest.course_id, course_name:latest.purpose === "registration" ? "Registration Fee" : "Course Fee" });
    } else if (!latest || latest.screenshot_path) {
      setPaymentTarget(current => latest?.screenshot_path && current?.id === latest.id ? null : current);
    }
  }, [profile]);

  const loadAdminPayments = useCallback(async () => {
    if (profile?.role !== "admin") return;
    const fetchRows = async (status) => {
      const { data, error } = await sb.from("student_payments")
        .select("id,student_id,purpose,course_id,amount,utr_number,screenshot_path,status,submitted_at,rejection_reason,refund_status,refund_qr_path,refund_requested_at,refund_returned_at")
        .eq("status", status).order("submitted_at", { ascending:true });
      if (error) throw error;
      return data || [];
    };
    try {
      const [pendingRows, rejectedRows] = await Promise.all([
        fetchRows("pending"), fetchRows("rejected")
      ]);
      const returnedRows = rejectedRows.filter(row => row.refund_status === "returned");
      const openRejectedRows = rejectedRows.filter(row => row.refund_status !== "returned");
      const allRows = [...pendingRows, ...rejectedRows];
      const ids = [...new Set(allRows.map(row=>row.student_id))];
      const { data:people, error:peopleError } = ids.length
        ? await sb.from("profiles").select("id,full_name,address,roll_no").in("id",ids)
        : {data:[],error:null};
      if (peopleError) throw peopleError;
      const peopleMap = Object.fromEntries((people || []).map(person=>[person.id,person]));
      const courseIds = [...new Set(allRows.filter(row=>row.purpose==="course" && row.course_id).map(row=>row.course_id))];
      const { data:courseRows, error:courseError } = courseIds.length
        ? await sb.from("courses").select("id,name,description,fee,class_days,start_time,end_time").in("id",courseIds)
        : {data:[],error:null};
      if (courseError) throw courseError;
      const courseMap = Object.fromEntries((courseRows || []).map(course=>[course.id,course]));
      const attach = rows => rows.map(row=>({...row,student:peopleMap[row.student_id] || null,course:courseMap[row.course_id] || null}));
      const pending = attach(pendingRows), rejected = attach(openRejectedRows), returned = attach(returnedRows);
      setAdminPayments(pending); setRejectedPayments(rejected); setReturnedPayments(returned);
      const urls = {};
      for (const row of [...pending, ...rejected]) {
        if (row.screenshot_path) {
          const { data:urlData } = await sb.storage.from("payment-proofs").createSignedUrl(row.screenshot_path,300);
          if (urlData?.signedUrl) urls[row.id] = urlData.signedUrl;
        }
      }
      const refundUrls = {};
      for (const row of rejected) {
        if (row.refund_qr_path) {
          const { data:urlData } = await sb.storage.from("refund-proofs").createSignedUrl(row.refund_qr_path,300);
          if (urlData?.signedUrl) refundUrls[row.id] = urlData.signedUrl;
        }
      }
      setPaymentProofUrls(urls); setRefundQrUrls(refundUrls);
    } catch (error) { setMsg("Admin payment lists failed: " + error.message); }
  }, [profile]);
  // Register these effects after the callbacks are initialized to avoid
  // accessing their const bindings during component initialization.
  useEffect(() => {
    if (profile?.role === "student") loadMyPendingPayment();
  }, [profile, loadMyPendingPayment]);

  useEffect(() => {
    if (profile?.role === "admin") loadAdminPayments();
  }, [profile, loadAdminPayments]);

  async function reviewPayment(paymentId, decision, reason="") {
    if (profile?.role !== "admin") return;
    if (decision === "rejected" && !reason.trim()) { setMsg("Please enter a rejection reason."); return; }
    setLoading(true); setMsg("");
    try {
      const result = await invoke({ action:"review_payment", payment_id:paymentId, decision, rejection_reason:reason.trim() });
      setMsg(result.message || `Payment ${decision}.`);
      setRejectionTarget(null); setRejectionReason("");
      await loadAdminPayments(); await loadDashboard(); await loadCourses();
    } catch (error) { setMsg("Payment review failed: " + error.message); }
    finally { setLoading(false); }
  }

  async function submitRefundQr(payment) {
    if (!payment?.id || !refundFile || !session?.user?.id) return;
    setRefundBusy(true); setMsg("");
    try {
      if (!["image/jpeg","image/png","image/webp"].includes(refundFile.type)) throw new Error("Upload your UPI QR as JPG, PNG or WEBP.");
      if (refundFile.size > 5 * 1024 * 1024) throw new Error("QR image must be 5 MB or smaller.");
      const path = `${session.user.id}/${payment.id}/${Date.now()}-${refundFile.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
      const { error: uploadError } = await sb.storage.from("refund-proofs").upload(path,refundFile,{upsert:false,contentType:refundFile.type});
      if (uploadError) throw uploadError;
      try { await invoke({action:"submit_refund_qr",payment_id:payment.id,refund_qr_path:path}); }
      catch (error) { await sb.storage.from("refund-proofs").remove([path]); throw error; }
      setRefundFile(null); setMsg("Your UPI QR code was submitted. Refund processing is expected within 2 days.");
      await loadMyPendingPayment();
    } catch (error) { setMsg("Refund QR submission failed: "+error.message); }
    finally { setRefundBusy(false); }
  }

  async function markRefundReturned(paymentId) {
    if (profile?.role !== "admin") return;
    if (!window.confirm("Confirm that the refund has actually been sent to the student?")) return;
    setLoading(true); setMsg("");
    try {
      const result = await invoke({action:"mark_refund_returned",payment_id:paymentId});
      setMsg(result.message || "Refund marked as returned.");
      await loadAdminPayments();
    } catch (error) { setMsg("Could not mark refund returned: "+error.message); }
    finally { setLoading(false); }
  }

  async function createBatch(e) {
    e.preventDefault();
    if (profile?.role !== "admin") return;
    setLoading(true);
    const payload = {
      name: newName.trim(), subject: subject.trim(),
      class_days: days.split(",").map(x => x.trim()).filter(Boolean),
      start_time: startTime, end_time: endTime
    };
    const result = editingBatchId
      ? await sb.from("batches").update(payload).eq("id", editingBatchId)
      : await sb.from("batches").insert({ ...payload, active:true, public_admission_enabled:false });
    setLoading(false);
    if (result.error) { setMsg((editingBatchId ? "Batch update" : "Batch creation") + " failed: " + result.error.message); return; }
    const wasEditing = Boolean(editingBatchId);
    setEditingBatchId(null); setNewName(""); setSubject("");
    setDays("Mon, Wed, Fri"); setStartTime("19:00"); setEndTime("20:00");
    setMsg(wasEditing ? "Batch updated successfully." : "Batch created successfully.");
    await loadDashboard();
    await loadPublicBatches();
  }

  function startBatchEdit(batch) {
    setEditingBatchId(batch.id);
    setNewName(batch.name || "");
    setSubject(batch.subject || "");
    setDays((batch.class_days || []).join(", "));
    setStartTime(batch.start_time?.slice(0,5) || "19:00");
    setEndTime(batch.end_time?.slice(0,5) || "20:00");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteBatch(batch) {
    if (profile?.role !== "admin") return;
    if (!window.confirm(`Archive batch ${batch.name}? It will remain in Archived Batches for 30 days and can be restored during that period.`)) return;
    setLoading(true);
    const result = await sb.from("batches")
      .update({ active:false, public_admission_enabled:false, archived_at:new Date().toISOString() })
      .eq("id", batch.id);
    setLoading(false);
    if (result.error) { setMsg("Batch archive failed: " + result.error.message); return; }
    setMsg(`${batch.name} archived. It can be restored within 30 days.`);
    await loadDashboard();
    await loadArchivedBatches();
    await loadPublicBatches();
  }

  async function loadArchivedBatches() {
    if (profile?.role !== "admin") return;
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await sb.from("batches").select("*")
      .eq("active", false).not("archived_at", "is", null)
      .gte("archived_at", cutoff).order("archived_at", { ascending:false });
    if (error) { setMsg("Archived batch load failed: " + error.message); return; }
    setArchivedBatches(data || []);
  }

  async function restoreArchivedBatch(batch) {
    if (profile?.role !== "admin") return;
    if (!window.confirm(`Restore ${batch.name}? It will become active again. Public admission will remain closed.`)) return;
    setLoading(true);
    const { error } = await sb.from("batches")
      .update({ active:true, archived_at:null, public_admission_enabled:false })
      .eq("id", batch.id);
    setLoading(false);
    if (error) { setMsg("Batch restore failed: " + error.message); return; }
    setMsg(`${batch.name} restored successfully. Open public admission separately if required.`);
    await loadDashboard();
    await loadArchivedBatches();
  }

  async function openBatchStudents(batch) {
    if (!profile || !["admin","teacher"].includes(profile.role)) return;
    setBatchStudentsTarget(batch);
    setBatchStudentsBusy(true);
    setBatchStudents([]);
    const { data: rows, error } = await sb.from("enrollments")
      .select("student_id").eq("batch_id", batch.id);
    if (error) {
      setMsg("Could not load batch students: " + error.message);
      setBatchStudentsBusy(false);
      return;
    }
    const ids = [...new Set((rows || []).map(row => row.student_id))];
    if (!ids.length) {
      setBatchStudents([]);
      setBatchStudentsBusy(false);
      return;
    }
    const { data: people, error: peopleError } = await sb.from("profiles")
      .select("id,full_name,roll_no,address,approval_status,photo_url")
      .in("id", ids).order("full_name");
    setBatchStudentsBusy(false);
    if (peopleError) { setMsg("Could not load student profiles: " + peopleError.message); return; }
    setBatchStudents(people || []);
  }

  async function togglePublicAdmission(batch) {
    if (profile?.role !== "admin") return;
    const nextValue = !batch.public_admission_enabled;
    setLoading(true);
    const { error } = await sb.from("batches")
      .update({ public_admission_enabled: nextValue })
      .eq("id", batch.id);
    setLoading(false);
    if (error) {
      setMsg("Could not update public admission setting: " + error.message);
      return;
    }
    setMsg(`${batch.name}: public admission ${nextValue ? "enabled" : "disabled"}.`);
    await loadDashboard();
    await loadPublicBatches();
  }

  async function saveAttendance() {
    if (!["admin","teacher"].includes(profile?.role) || !selectedBatch) return;
    if (!students.length) { setMsg("No students enrolled in this batch."); return; }
    const rows = students.map(student => ({
      batch_id:selectedBatch, student_id:student.id, class_date:classDate,
      status:attendance[student.id] || "absent", marked_by:profile.id
    }));
    setLoading(true);
    const { error } = await sb.from("attendance").upsert(rows, { onConflict:"batch_id,student_id,class_date" });
    setLoading(false);
    setMsg(error ? "Attendance error: " + error.message : "Attendance saved.");
  }
  async function createUser(e) {
    e.preventDefault(); setLoading(true); setMsg("");
    try {
      const result = await invoke({ action:"create_user", ...userForm });
      setMsg(result.message || "Account created successfully.");
      setUserForm({ role:"student", full_name:"", address:"", email:"", password:"", batch_ids:[] });
      await loadDashboard();
    } catch (err) { setMsg(err.message); }
    finally { setLoading(false); }
  }
  async function reviewAdmission(student_id, decision) {
    setLoading(true);
    try {
      throw new Error("Registration approval must be completed from Pending Payments using the payment review action.");
      await loadDashboard();
    } catch (err) { setMsg(err.message); }
    finally { setLoading(false); }
  }
  function compressStudentPhoto(file) {
    return new Promise((resolve, reject) => {
      if (!file?.type?.startsWith("image/")) return reject(new Error("Please choose an image file."));
      const image = new Image();
      const objectUrl = URL.createObjectURL(file);
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 300; canvas.height = 300;
        const ctx = canvas.getContext("2d");
        const scale = Math.max(300 / image.width, 300 / image.height);
        const width = image.width * scale, height = image.height * scale;
        ctx.drawImage(image, (300-width)/2, (300-height)/2, width, height);
        URL.revokeObjectURL(objectUrl);
        let quality = 0.82;
        const attempt = () => canvas.toBlob(blob => {
          if (!blob) return reject(new Error("Could not compress image."));
          if (blob.size <= 100 * 1024 || quality <= 0.38) resolve(new File([blob], "student.webp", { type:"image/webp" }));
          else { quality -= 0.08; canvas.toBlob(next => {
            if (!next) return reject(new Error("Could not compress image."));
            if (next.size <= 100*1024 || quality <= 0.38) resolve(new File([next], "student.webp", {type:"image/webp"}));
            else { quality -= 0.08; attempt(); }
          }, "image/webp", quality); }
        }, "image/webp", quality);
        attempt();
      };
      image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error("Image could not be opened.")); };
      image.src = objectUrl;
    });
  }

  async function changeStudentPhoto(student, file) {
    if (!file || profile?.role !== "admin") return;
    setPhotoBusy(true); setMsg("");
    try {
      const compressed = await compressStudentPhoto(file);
      const path = `${student.id}/${Date.now()}.webp`;
      const { error: uploadError } = await sb.storage.from("student-photos").upload(path, compressed, { contentType:"image/webp", upsert:false });
      if (uploadError) throw uploadError;
      const { data: publicData } = sb.storage.from("student-photos").getPublicUrl(path);
      const oldPath = student.photo_url?.includes("/student-photos/") ? student.photo_url.split("/student-photos/")[1].split("?")[0] : null;
      const { error: updateError } = await sb.from("profiles").update({ photo_url:publicData.publicUrl }).eq("id", student.id);
      if (updateError) {
        await sb.storage.from("student-photos").remove([path]);
        throw updateError;
      }
      if (oldPath) await sb.storage.from("student-photos").remove([decodeURIComponent(oldPath)]);
      setMsg("Student photo updated successfully.");
      await loadDashboard();
    } catch (err) { setMsg("Photo update failed: " + err.message); }
    finally { setPhotoBusy(false); }
  }

  function openStudentEdit(student) {
    setEditingStudent(student);
    setEditForm({ full_name:student.full_name || "", address:student.address || "" });
  }

  async function saveStudentEdit(e) {
    e.preventDefault();
    if (!editingStudent || profile?.role !== "admin") return;
    setLoading(true);
    const { error } = await sb.from("profiles").update({ full_name:editForm.full_name.trim(), address:editForm.address.trim() }).eq("id", editingStudent.id);
    setLoading(false);
    if (error) { setMsg("Student update failed: " + error.message); return; }
    setEditingStudent(null); setMsg("Student details updated."); await loadDashboard();
  }

  async function saveBatchTransfer() {
    if (!transferStudent || !transferBatch || profile?.role !== "admin") return;
    if (!window.confirm(`Transfer ${transferStudent.full_name} to the selected batch?`)) return;
    setLoading(true);
    const { error } = await sb.rpc("admin_transfer_student", { p_student_id:transferStudent.id, p_batch_id:transferBatch });
    setLoading(false);
    if (error) { setMsg("Batch transfer failed: " + error.message); return; }
    setTransferStudent(null); setTransferBatch(""); setMsg("Student transferred successfully."); await loadDashboard();
  }

  async function leaveStudentFromBatch() {
    if (profile?.role !== "admin" || !leaveStudent || !leaveBatch) return;
    const batch = batches.find(item => item.id === leaveBatch);
    if (!window.confirm(`Remove ${leaveStudent.full_name} from ${batch?.name || "this batch"}? Their student account and roll number will remain unchanged.`)) return;
    setLoading(true);
    const { error } = await sb.rpc("admin_leave_student_batch", {
      p_student_id: leaveStudent.id,
      p_batch_id: leaveBatch
    });
    setLoading(false);
    if (error) {
      setMsg("Leave batch failed: " + error.message + ". Run the batch leave SQL migration first.");
      return;
    }
    setLeaveStudent(null);
    setLeaveBatch("");
    setMsg(`${leaveStudent.full_name} has been removed from ${batch?.name || "the batch"}. Their account and roll number are preserved.`);
    await loadDashboard();
    await loadCourses();
  }

  const toggleBatch = id => setUserForm(old => ({
    ...old, batch_ids:old.batch_ids.includes(id)
      ? old.batch_ids.filter(x => x !== id) : [...old.batch_ids, id]
  }));

  const batchesForAdmission = publicBatches;

  if (!sb) return <main className="panel"><h2>Supabase configuration missing</h2><p>Check .env.local.</p></main>;
  if (!session) return <>
    <style>{`@media (max-width: 980px) { .auth-layout { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } .auth-layout .status-panel { grid-column: 1 / -1 !important; max-width: none !important; } } @media (max-width: 680px) { .auth-layout { grid-template-columns: 1fr !important; } .auth-layout .status-panel { grid-column: auto !important; } .auth-layout .status-panel form { grid-template-columns: 1fr !important; } .auth-layout .status-panel form button { width: 100%; } }`}</style>
    <header><b>🎯 LAKSHYA LMS</b><span>Learn • Practice • Achieve</span></header>
    <main className="auth-layout" style={{display:"grid",gridTemplateColumns:"minmax(250px, 0.9fr) minmax(300px, 1.15fr) minmax(270px, 0.95fr)",alignItems:"start",gap:"18px",maxWidth:"1440px",margin:"24px auto",padding:"0 20px"}}>
      <section className="hero">
        <h1>Academy Management</h1><p>Live classes · Attendance · Notes · Tests</p>
        <form onSubmit={login}>
          <h2>Login</h2>
          <label>Email<input type="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
          <button className="primary" disabled={loading}>{loading ? "Please wait..." : "Sign in"}</button>
        </form>
        {msg && <p className="notice" role="status">{msg}</p>}
      </section>
      <section className="panel admission-panel">
        <h2>Student Admission</h2>
        <p>Register first, then pay the ₹50 registration fee and upload your payment proof.</p>
        <form onSubmit={publicRegister}>
          <label>Full name<input value={reg.full_name} onChange={e=>setReg({...reg,full_name:e.target.value})} required /></label>
          <label>Address<textarea value={reg.address} onChange={e=>setReg({...reg,address:e.target.value})} required /></label>
          <label>Email<input type="email" value={reg.email} onChange={e=>setReg({...reg,email:e.target.value})} required /></label>
          <label>Password (minimum 8 characters)<input type="password" minLength="8" value={reg.password} onChange={e=>setReg({...reg,password:e.target.value})} required /></label>
          <label>Select batch<select value={reg.batch_id} onChange={e=>setReg({...reg,batch_id:e.target.value})} required>
            <option value="">Choose batch</option>
            {batchesForAdmission.map(b=><option key={b.id} value={b.id}>{b.name} — {b.subject}</option>)}
          </select></label>
          <button className="primary" disabled={loading || !batchesForAdmission.length}>{loading ? "Creating account..." : "Continue to ₹50 Payment"}</button>
          {!batchesForAdmission.length && (
            <p className="small-muted">
              {publicBatchError
                ? "Could not load admission batches: " + publicBatchError
                : "Admission batches are temporarily unavailable. Please contact the academy."}
            </p>
          )}
          {admissionMsg && (
            <div
              className={`admission-feedback ${admissionSuccess ? "admission-success" : "admission-error"}`}
              role="status"
              aria-live="polite"
            >
              <strong>{admissionSuccess ? "✓ Request received" : "⚠ Please check"}</strong>
              <span>{admissionMsg}</span>
              {admissionSuccess && (
                <small>You are signed in for payment submission only. LMS access will be enabled after the academy admin approves your payment.</small>
              )}
            </div>
          )}
        </form>
      </section>
      <section className="panel status-panel" style={{gridColumn:"auto",width:"100%",maxWidth:"none",justifySelf:"stretch",boxSizing:"border-box",marginTop:"0",padding:"22px 20px"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:"16px",flexWrap:"wrap",marginBottom:"12px"}}>
          <div><h2 style={{marginBottom:"6px"}}>Check Admission Status</h2><p style={{margin:0}}>Track your admission request using the same details you submitted.</p></div>
          <span style={{fontSize:"12px",fontWeight:700,letterSpacing:".04em",padding:"7px 11px",borderRadius:"999px",background:"#eef2ff",color:"#263b70"}}>APPLICATION TRACKER</span>
        </div>
        <form onSubmit={checkApplicationStatus} style={{display:"grid",gridTemplateColumns:"1fr",alignItems:"stretch",gap:"12px"}}>
          <label>Email / Gmail<input type="email" value={statusLookup.email} onChange={e=>setStatusLookup({...statusLookup,email:e.target.value})} required /></label>
          <label>Full name<input value={statusLookup.full_name} onChange={e=>setStatusLookup({...statusLookup,full_name:e.target.value})} required /></label>
          <button className="primary" disabled={statusBusy} style={{height:"42px",whiteSpace:"nowrap",width:"100%"}}>{statusBusy ? "Checking..." : "Check Status"}</button>
        </form>
        {statusError && <p className="notice" role="alert">{statusError}</p>}
        {statusResult && <div className="admission-feedback admission-success" role="status" aria-live="polite">
          <strong>{statusResult.status === "approved" ? "✓ Admission Approved" : statusResult.status === "rejected" ? "Admission Rejected" : "Under Process"}</strong>
          <span>{statusResult.message}</span>
          {statusResult.status === "approved" && <small>Welcome to Lakshya Competitive Academy. You can now log in using your existing account details and view available courses.</small>}
          {statusResult.status === "rejected" && <small>Please contact the academy regarding the next steps for your payment.</small>}
          {statusResult.payments?.length > 0 && <div className="status-payment-list">{statusResult.payments.map((item,i)=><p key={item.id || i}><b>{item.purpose === "registration" ? "Registration payment" : "Course payment"}</b>{item.course_name ? ` — ${item.course_name}` : ""}: {item.status === "approved" ? "Approved" : item.status === "rejected" ? "Rejected" : "Under Process"}</p>)}</div>}
        </div>}
      </section>
    </main>
    <footer>Lakshya Competitive Academy</footer>
  </>;

  if (loading && !profile) return <main className="panel">Loading account...</main>;
  if (!profile) return <main className="panel"><h2>Account status</h2><p>{msg || "Profile not found. Ask the admin for assistance."}</p><button onClick={logout}>Logout</button></main>;

  if (profile.role === "student" && profile.approval_status !== "approved") return <>
    <header><b>🎯 LAKSHYA LMS</b><span>Learn • Practice • Achieve</span></header>
    <main><section className="panel payment-panel"><div className="dashboard-top"><div><h2>Admission Payment</h2><p>Welcome, {profile.full_name}</p></div><button onClick={logout}>Logout</button></div>
      {myPendingPayment?.status === "rejected" && myPendingPayment?.refund_status === "returned" ? <>
        <p className="notice">Your ₹50 registration refund has been marked as returned by the Academy.</p>
      </> : myPendingPayment?.status === "rejected" ? <>
        <p className="payment-status-rejected"><b>Your registration payment was rejected.</b></p>
        <p>Reason: {myPendingPayment.rejection_reason || "Please contact the academy admin."}</p>
        {myPendingPayment.refund_qr_path ? <p className="notice">Your UPI QR has been submitted. Refund processing is expected within 2 days.</p> : <>
          <p>Upload your own UPI QR code to receive the refund.</p>
          <form className="form-grid" onSubmit={e=>{e.preventDefault();submitRefundQr(myPendingPayment);}}>
            <label>Your UPI QR image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setRefundFile(e.target.files?.[0] || null)} required /></label>
            <button className="primary" disabled={refundBusy || !refundFile}>{refundBusy ? "Uploading..." : "Submit Refund QR"}</button>
          </form>
          <p className="small-muted">Expected refund processing time: within 2 days after QR submission.</p>
        </>}
      </> : <>
        <p>Your admission is pending. Complete the ₹50 registration payment and submit the proof. LMS access will be enabled after admin approval.</p>
        <img className="payment-qr-image" src="/payment-qr.png" alt="Lakshya Academy PhonePe payment QR code" />
        <h3>Registration Fee: ₹50</h3>
        {paymentTarget?.id ? <form className="form-grid" onSubmit={submitPaymentProof}><label>Payment screenshot<input type="file" accept="image/*" onChange={e=>setPaymentFile(e.target.files?.[0] || null)} required /></label><label>UTR / Transaction ID<input value={paymentUtr} onChange={e=>setPaymentUtr(e.target.value)} required placeholder="Enter UTR number" /></label><button className="primary" disabled={paymentBusy || !paymentFile}>{paymentBusy ? "Uploading..." : "Submit Payment Proof"}</button></form> : myPendingPayment?.status === "pending" ? <p className="notice">Payment proof received. Please wait up to 48 hours for admin approval.</p> : <p>Payment request is being prepared. Refresh this page shortly or contact the academy.</p>}
      </>}
      {msg && <p className="notice" role="status">{msg}</p>}
    </section></main><footer>Lakshya Competitive Academy</footer>
  </>;

  const isAdmin = profile.role === "admin";
  const isStaff = ["admin","teacher"].includes(profile.role);
  const searchValue = studentSearch.trim().toLowerCase();
  const filteredStudents = searchValue
    ? allStudents.filter(student => String(student.roll_no || "").toLowerCase().includes(searchValue))
    : allStudents;
  const nav = isAdmin
    ? ["Overview","Batches","Courses","Notice","Students","Teachers","User Management","Admissions","Rejected Candidates","Refunded","Attendance","Live Class","Notes","Tests","Fees"]
    : profile.role === "teacher"
      ? ["Overview","Batches","Students","User Management","Attendance","Live Class","Notes","Tests"]
      : ["Overview","Batches","Notice","Live Class","Notes","Tests","Apply New Course","Payment"];

  return <>
    <header><b>🎯 LAKSHYA LMS</b><span>Learn • Practice • Achieve</span></header>
    <main><section className="panel">
      <div className="dashboard-top"><div><h2>Welcome, {profile.full_name}</h2><p>Account: {profile.role}</p></div><div className="student-header-actions">{profile.role === "student" && <span className="header-roll">ROLL NO. <b>{profile.roll_no || "Pending"}</b></span>}<button onClick={logout}>Logout</button></div></div>
      <nav className="dashboard-nav">{nav.map(item=><button key={item} className={tab===item?"active-tab":""} onClick={()=>{setTab(item);setMsg("");}}>{item}</button>)}</nav>
      <h2>{tab}</h2>

      {tab==="Overview" && <>
        <h3>{isAdmin?"Academy Overview":profile.role==="teacher"?"My Teaching Batches":"My Classes"}</h3>
        <div className="cards">
          <article><strong>{batches.length}</strong><span>{isAdmin?"Total Batches":"My Batches"}</span></article>
          {isAdmin && <article><strong>{allStudents.length}</strong><span>Registered Students</span></article>}
          {isAdmin && <article><strong>{pending.length}</strong><span>Pending Admissions</span></article>}
        </div>
        {profile.role === "student" ? <>
          <div className="student-course-heading"><h3>My Courses</h3><button className="primary" onClick={()=>setTab("Apply New Course")}>Apply for New Course</button></div>
          {myCourses.length ? <div className="course-grid">{myCourses.map(item=><article className="course-card" key={item.id}>
            <div className="course-card-top"><span className="course-kicker">LAKSHYA COURSE</span><span className={`course-status course-status-${item.status}`}>{item.status}</span></div>
            <h3>{item.course?.name || "Course"}</h3><p>{item.course?.description || "Complete preparation programme"}</p>
            <p><b>Days:</b> {(item.course?.class_days || []).join(", ")}</p><p><b>Time:</b> {item.course?.start_time?.slice(0,5)} – {item.course?.end_time?.slice(0,5)}</p>
            <div className="course-subject-pills">{(item.course?.subjects || []).map(subject=><span key={subject.id}>{subject.subject_name}</span>)}</div>
            {item.status === "pending" && <p className="small-muted">Your application is waiting for admin approval.</p>}
            {item.status === "approved" && <><p className="course-approved-note">Your course application is approved.</p><div className="course-joined-batches"><b>Assigned batches:</b>{(item.course?.assigned_batches||[]).map(batch=><span key={batch.id}>{batch.name} · {batch.subject} · {batch.start_time?.slice(0,5)}–{batch.end_time?.slice(0,5)}</span>)}</div>{studentJoinedCourseIds.includes(item.course_id) ? <button className="course-applied-button" disabled>All Course Batches Joined</button> : <button className="primary" disabled={joiningCourseId===item.course_id || !(item.course?.assigned_batches||[]).length} onClick={()=>joinAllCourseBatches(item.course_id)}>{joiningCourseId===item.course_id?"Joining...":"JOIN NOW — Join All Batches"}</button>}</>}
          </article>)}</div> : <div className="course-empty"><h3>You have not joined any course yet.</h3><p>Explore available courses and submit an application.</p><button className="primary" onClick={()=>setTab("Apply New Course")}>Explore Courses</button></div>}
        </> : batches.length ? <div className="cards">{batches.map(b=><article key={b.id}><h3>{b.name}</h3><p><b>Subject:</b> {b.subject}</p><p><b>Days:</b> {(b.class_days||[]).join(", ")}</p><p><b>Time:</b> {b.start_time?.slice(0,5)} – {b.end_time?.slice(0,5)}</p></article>)}</div> : <p>No batches assigned/enrolled yet.</p>}
      </>}

      {tab==="Apply New Course" && profile.role === "student" && <>
        <div className="course-page-intro"><span className="course-kicker">LEARN • PRACTICE • ACHIEVE</span><h3>Explore & Apply for a Course</h3><p>Choose a course once. All included subjects are covered under the same course enrollment.</p></div>
        {courses.length ? <div className="course-grid">{courses.map(course=>{
          const existing = myCourses.find(item=>item.course_id === course.id);
          return <article className="course-card course-featured" key={course.id}>
            <div className="course-card-top"><span className="course-kicker">COMPLETE PREPARATION</span><span className="course-status course-status-open">Admission Open</span></div>
            <h3>{course.name}</h3><p>{course.description}</p><p><b>Course fee:</b> ₹{Number(course.fee || 0).toFixed(2)}</p>
            <div className="course-schedule"><div><span>Class days</span><b>{(course.class_days || []).join(", ")}</b></div><div><span>Class time</span><b>{course.start_time?.slice(0,5)} – {course.end_time?.slice(0,5)}</b></div></div>
            <h4>Included subjects</h4><div className="course-subject-list">{course.subjects.map((subject,index)=><div key={subject.id}><b>{String(index+1).padStart(2,"0")}</b><span>{subject.subject_name}</span><small>{subject.class_day}</small></div>)}</div>
            {course.assigned_batches?.length > 0 && <div className="course-joined-batches"><b>Course batches:</b>{course.assigned_batches.map(batch=><span key={batch.id}>{batch.name} · {batch.subject} · {batch.class_days?.join(", ")} · {batch.start_time?.slice(0,5)}–{batch.end_time?.slice(0,5)}</span>)}</div>}
            {existing?.status === "approved" ? <button type="button" className="primary" onClick={()=>setCourseDetailsTarget(course)}>See Batch Details</button> : existing?.status === "pending" ? <button className="course-applied-button" disabled>Application Pending</button> : existing?.status === "rejected" ? <button className="course-applied-button" disabled>Previously Rejected — Contact Admin</button> : <button className="primary" disabled={loading} onClick={()=>applyForCourse(course.id)}>{loading ? "Please wait..." : "Apply for this Course"}</button>}
          </article>;
        })}</div> : <p className="empty-attendance">No courses are currently open for admission.</p>}
      </>}

      {courseDetailsTarget && <div className="student-modal-backdrop"><div className="student-edit-modal batch-students-modal">
        <h3>{courseDetailsTarget.name} — Batch Details</h3><p>{courseDetailsTarget.description}</p>
        {(courseDetailsTarget.assigned_batches || []).length ? (courseDetailsTarget.assigned_batches || []).map(batch=><article className="course-card" key={batch.id}>
          <h4>{batch.name}</h4><p>{batch.subject}</p><p><b>Days:</b> {(batch.class_days || []).join(", ")}</p><p><b>Time:</b> {batch.start_time?.slice(0,5)} – {batch.end_time?.slice(0,5)}</p>
        </article>) : <p>No batch timetable has been assigned yet. Please contact the academy.</p>}
        <button type="button" onClick={()=>setCourseDetailsTarget(null)}>Close</button>
      </div></div>}
      {tab==="Payment" && profile.role === "student" && <section className="payment-panel">
        <h3>Course Payment</h3>
        {myRejectedPayments.length > 0 && <div className="rejected-refund-list">
          <h4>Rejected Payments — Refund Status</h4>
          {myRejectedPayments.map(payment=><article className="payment-review-card" key={payment.id}>
            <p className="payment-status-rejected"><b>{payment.purpose === "registration" ? "Registration Fee" : "Course Fee"} — Rejected</b></p>
            {payment.purpose === "course" && <p><b>Course:</b> {courses.find(c=>c.id===payment.course_id)?.name || "Course details unavailable"}</p>}
            <p><b>Refund amount:</b> ₹{Number(payment.amount||0).toFixed(2)}</p>
            <p><b>Admin reason:</b> {payment.rejection_reason || "No reason was saved for this older rejection. Please contact the academy."}</p>
            {payment.refund_status === "returned" ? <p className="payment-status-pending"><b>Refund returned by the Academy.</b></p> : payment.refund_qr_path ? <p className="notice">UPI QR submitted. Refund is awaiting Admin processing.</p> : <>
              <p>Upload your UPI QR for this rejected payment only.</p>
              <form className="form-grid" onSubmit={e=>{e.preventDefault();submitRefundQr(payment);}}>
                <label>Your UPI QR image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setRefundFile(e.target.files?.[0] || null)} required /></label>
                <button className="primary" disabled={refundBusy || !refundFile}>{refundBusy ? "Uploading..." : "Submit Refund QR"}</button>
              </form>
              <p className="small-muted">Expected refund processing time: within 2 days after QR submission.</p>
            </>}
          </article>)}
        </div>}
        {paymentTarget?.id ? <>
          <p><b>{paymentTarget.course_name}</b> · Amount: ₹{Number(paymentTarget.amount).toFixed(2)}</p>
          <img className="payment-qr-image" src="/payment-qr.png" alt="Academy payment QR code"/>
          <form className="form-grid" onSubmit={submitPaymentProof}>
            <label>Payment screenshot<input type="file" accept="image/*" onChange={e=>setPaymentFile(e.target.files?.[0] || null)} required /></label>
            <label>UTR / Transaction ID<input value={paymentUtr} onChange={e=>setPaymentUtr(e.target.value)} required /></label>
            <button className="primary" disabled={paymentBusy || !paymentFile}>{paymentBusy ? "Uploading..." : "Submit Payment Proof"}</button>
          </form>
        </> : myPendingPayment?.status === "pending" && myPendingPayment?.screenshot_path ? <>
          <p><b>{myPendingPayment.purpose === "registration" ? "Registration Fee" : "Course Fee"}</b></p>
          <p>Amount: ₹{Number(myPendingPayment.amount || 0).toFixed(2)}</p>
          <p className="payment-status-pending"><b>Payment Under Review</b></p>
          <p className="small-muted">Your screenshot and UTR have been submitted. Please wait for Admin review. Do not submit another payment for the same request.</p>
        </> : <p className="small-muted">No active payment request. You can apply for a course from the Apply New Course section.</p>}
        {myPendingPayment && <p className="small-muted">Latest payment status: {myPendingPayment.status}</p>}
      </section>}

      {tab==="Courses" && isAdmin && <>
        <div className="course-page-intro"><span className="course-kicker">ADMIN COURSE CONTROL</span><h3>{courseForm.id ? "Edit Course" : "Create New Course"}</h3><p>Create a course once, add its subjects and timetable, then link it to an admission notice.</p></div>
        <form className="form-grid admin-course-form" onSubmit={saveCourse}>
          <label>Course name<input value={courseForm.name} onChange={e=>setCourseForm({...courseForm,name:e.target.value})} required placeholder="e.g. CHSL PRO" /></label>
          <label>Description<textarea value={courseForm.description} onChange={e=>setCourseForm({...courseForm,description:e.target.value})} /></label>
          <label>Class days<input value={courseForm.class_days} onChange={e=>setCourseForm({...courseForm,class_days:e.target.value})} placeholder="Mon, Tue, Wed, Sat" /></label>
          <label>Start time<input type="time" value={courseForm.start_time} onChange={e=>setCourseForm({...courseForm,start_time:e.target.value})} required /></label>
          <label>End time<input type="time" value={courseForm.end_time} onChange={e=>setCourseForm({...courseForm,end_time:e.target.value})} required /></label>
          <label>Course fee (₹)<input type="number" min="1" step="0.01" value={courseForm.fee} onChange={e=>setCourseForm({...courseForm,fee:e.target.value})} required /></label>
          <label className="full-width-field">Subjects (one per line: Subject|Day)<textarea rows="5" value={courseForm.subjects} onChange={e=>setCourseForm({...courseForm,subjects:e.target.value})} placeholder={'Mathematics|Mon\nReasoning|Tue\nEnglish|Wed\nGK & GS|Sat'} /></label>
          <div className="full-width-field course-batch-assignment"><h4>Assign batches to this course (Admin only)</h4><p className="small-muted">Students will join every selected batch with one click after course approval.</p><div className="course-batch-checkbox-grid">{(profile.role === "admin" ? batches : []).map(batch=><label key={batch.id}><input type="checkbox" checked={selectedCourseBatchIds.includes(batch.id)} onChange={e=>setSelectedCourseBatchIds(old=>e.target.checked?[...old,batch.id]:old.filter(id=>id!==batch.id))}/><span>{batch.name} · {batch.subject} · {(batch.class_days||[]).join(", ")} · {batch.start_time?.slice(0,5)}–{batch.end_time?.slice(0,5)}</span></label>)}</div>{!batches.length && <p className="small-muted">Create a batch first, then assign it here.</p>}</div>
          <div className="inline-actions"><button className="primary" disabled={loading}>{courseForm.id ? "Update Course" : "Create Course"}</button>{courseForm.id && <button type="button" onClick={()=>setCourseForm({id:null,name:"",description:"",class_days:"Mon, Tue, Wed, Sat",start_time:"18:00",end_time:"20:00",subjects:"Mathematics|Mon\nReasoning|Tue\nEnglish|Wed\nGK & GS|Sat"})}>Cancel Edit</button>}</div>
        </form>
        <div className="batch-section-heading"><h3>Active Courses</h3><button type="button" onClick={()=>setShowArchivedCourses(v=>!v)}>Archived Courses {showArchivedCourses ? "▲" : "▼"}</button></div>
        <div className="course-grid">{courses.filter(course=>course.active !== false && !course.archived_at).map(course=><article className="course-card" key={course.id}><div className="course-card-top"><span className="course-kicker">COURSE</span><span className="course-status course-status-open">Active</span></div><h3>{course.name}</h3><p><b>Course fee:</b> ₹{Number(course.fee || 0).toFixed(2)}</p><p className="course-enrolled-count"><b>{course.enrolled_count || 0}</b><span>Students joined</span></p><p>{course.description}</p><p><b>Days:</b> {(course.class_days||[]).join(", ")}</p><p><b>Time:</b> {course.start_time?.slice(0,5)} – {course.end_time?.slice(0,5)}</p><div className="course-subject-pills">{(course.subjects||[]).map(subject=><span key={subject.id}>{subject.subject_name} · {subject.class_day}</span>)}</div><div className="inline-actions"><button type="button" onClick={()=>{setCourseForm({id:course.id,name:course.name,description:course.description||"",class_days:(course.class_days||[]).join(", "),start_time:course.start_time?.slice(0,5)||"18:00",end_time:course.end_time?.slice(0,5)||"20:00",fee:String(course.fee ?? 0),subjects:(course.subjects||[]).map(x=>`${x.subject_name}|${x.class_day}`).join("\n")});setSelectedCourseBatchIds((course.assigned_batches||[]).map(batch=>batch.id));window.scrollTo({top:0,behavior:"smooth"});}}>Edit</button><button type="button" className="danger" onClick={()=>deleteCourse(course)} disabled={loading}>Archive Course</button></div></article>)}</div>
        {showArchivedCourses && <section className="archived-batch-panel"><h3>Archived in the last 30 days</h3><p className="small-muted">Archived courses can be restored within 30 days.</p>{courses.filter(course=>course.archived_at && new Date(course.archived_at).getTime() >= Date.now()-30*24*60*60*1000).length ? <div className="course-grid">{courses.filter(course=>course.archived_at && new Date(course.archived_at).getTime() >= Date.now()-30*24*60*60*1000).map(course=><article className="course-card" key={course.id}><h3>{course.name}</h3><p>Archived: {new Date(course.archived_at).toLocaleString()}</p><p><b>Restore deadline:</b> {new Date(new Date(course.archived_at).getTime()+30*24*60*60*1000).toLocaleDateString()}</p><button type="button" className="primary" disabled={loading} onClick={()=>restoreArchivedCourse(course)}>Restore Course</button></article>)}</div> : <p>No courses archived in the last 30 days.</p>}</section>}
      </>}

      {tab==="Notice" && <>
        {isAdmin && <><div className="course-page-intro"><span className="course-kicker">NOTICE MANAGEMENT</span><h3>{noticeForm.id ? "Edit Notice" : "Publish New Notice"}</h3></div>
          <form className="form-grid admin-course-form" onSubmit={saveNotice}>
            <label>Notice title<input value={noticeForm.title} onChange={e=>setNoticeForm({...noticeForm,title:e.target.value})} required /></label>
            <label>Notice type<select value={noticeForm.notice_type} onChange={e=>setNoticeForm({...noticeForm,notice_type:e.target.value})}><option value="admission">Admission</option><option value="general">General</option><option value="exam">Exam</option><option value="holiday">Holiday</option></select></label>
            <label className="full-width-field">Notice details<textarea rows="4" value={noticeForm.body} onChange={e=>setNoticeForm({...noticeForm,body:e.target.value})} required /></label>
            <label>Link course<select value={noticeForm.course_id} onChange={e=>setNoticeForm({...noticeForm,course_id:e.target.value,apply_enabled:e.target.value ? noticeForm.apply_enabled : false})}><option value="">No course linked</option>{courses.map(course=><option key={course.id} value={course.id}>{course.name}</option>)}</select></label>
            <label className="notice-check"><input type="checkbox" disabled={!noticeForm.course_id} checked={noticeForm.apply_enabled} onChange={e=>setNoticeForm({...noticeForm,apply_enabled:e.target.checked})} /> Show Apply Now button</label>
            <label className="notice-check"><input type="checkbox" checked={noticeForm.published} onChange={e=>setNoticeForm({...noticeForm,published:e.target.checked})} /> Publish notice</label>
            <div className="inline-actions"><button className="primary" disabled={loading}>{noticeForm.id ? "Update Notice" : "Publish Notice"}</button>{noticeForm.id && <button type="button" onClick={()=>setNoticeForm({id:null,title:"",body:"",notice_type:"admission",course_id:"",apply_enabled:false,published:true})}>Cancel Edit</button>}</div>
          </form>
        </>}
        <h3>{isAdmin ? "All Notices" : "Latest Notices"}</h3>
        <div className="notice-list">{notices.length ? notices.map(notice=>{
          const existing = myCourses.find(item=>item.course_id===notice.course_id);
          return <article className="notice-card" key={notice.id}><div className="course-card-top"><span className="course-kicker">{String(notice.notice_type||"general").toUpperCase()}</span><span className={`course-status ${notice.published?"course-status-open":"course-status-rejected"}`}>{notice.published?"Published":"Draft"}</span></div><h3>{notice.title}</h3><p>{notice.body}</p>{notice.course && <div className="notice-course-link"><b>Course:</b> {notice.course.name} · {(notice.course.class_days||[]).join(", ")} · {notice.course.start_time?.slice(0,5)}–{notice.course.end_time?.slice(0,5)}</div>}
            {notice.apply_enabled && notice.course_id && profile.role==="student" && (existing?.status==="approved" ? <button type="button" className="primary" onClick={()=>setCourseDetailsTarget(existing.course || courses.find(c=>c.id===notice.course_id) || null)}>See Batch Details</button> : existing?.status==="pending" ? <button className="course-applied-button" disabled>Application Pending</button> : existing?.status==="rejected" ? <button className="course-applied-button" disabled>Previously Rejected</button> : <button className="primary" disabled={loading} onClick={()=>applyFromNotice(notice)}>Apply Now</button>)}
            {isAdmin && <div className="inline-actions"><button type="button" onClick={()=>setNoticeForm({id:notice.id,title:notice.title,body:notice.body,notice_type:notice.notice_type,course_id:notice.course_id||"",apply_enabled:notice.apply_enabled,published:notice.published})}>Edit</button><button type="button" className="danger" onClick={()=>deleteNotice(notice)}>Delete</button></div>}
          </article>;
        }) : <p className="empty-attendance">No notices available.</p>}</div>
      </>}

      {tab==="Batches" && <>
        {isAdmin && <form className="form-grid" onSubmit={createBatch}>
          <h3 className="form-heading">{editingBatchId ? "Edit Batch" : "Create New Batch"}</h3>
          <label>Batch name<input value={newName} onChange={e=>setNewName(e.target.value)} required /></label>
          <label>Subject<input value={subject} onChange={e=>setSubject(e.target.value)} required /></label>
          <label>Class days<input value={days} onChange={e=>setDays(e.target.value)} /></label>
          <label>Start time<input type="time" value={startTime} onChange={e=>setStartTime(e.target.value)} /></label>
          <label>End time<input type="time" value={endTime} onChange={e=>setEndTime(e.target.value)} /></label>
          <div className="inline-actions"><button className="primary" disabled={loading}>{editingBatchId ? "Update Batch" : "Create Batch"}</button>{editingBatchId && <button type="button" onClick={()=>{setEditingBatchId(null);setNewName("");setSubject("");setDays("Mon, Wed, Fri");setStartTime("19:00");setEndTime("20:00");}}>Cancel Edit</button>}</div>
        </form>}
        <div className="batch-section-heading"><h3>Available Batches</h3>{isAdmin && <button type="button" onClick={async()=>{const next=!showArchivedBatches;setShowArchivedBatches(next);if(next) await loadArchivedBatches();}}>Archived Batches {showArchivedBatches ? "▲" : "▼"}</button>}</div>
        <p className="small-muted">Active batches are shown here. Archived batches remain recoverable for 30 days from their archive date.</p>
        {!showArchivedBatches && <div className="cards">{batches.filter(b=>b.active !== false).map(b=><article key={b.id}>
          <h3>{b.name}</h3><p>{b.subject}</p><p>{(b.class_days||[]).join(", ")}</p><p>{b.start_time?.slice(0,5)} – {b.end_time?.slice(0,5)}</p>
          <p><b>Public admission:</b> {b.public_admission_enabled ? "Open" : "Closed"}</p>
          <div className="inline-actions batch-admin-actions">
            {isStaff && <button type="button" onClick={()=>openBatchStudents(b)}>See Students</button>}
            {isAdmin && <><button type="button" onClick={()=>startBatchEdit(b)}>Edit</button>
            <button type="button" className="danger" onClick={()=>deleteBatch(b)} disabled={loading}>Archive</button>
            <button type="button" className={b.public_admission_enabled ? "danger" : "primary"} disabled={loading} onClick={()=>togglePublicAdmission(b)}>
              {b.public_admission_enabled ? "Close Public Admission" : "Open Public Admission"}
            </button></>}
          </div>
        </article>)}</div>}
        {!showArchivedBatches && !batches.some(b=>b.active !== false) && <p>No active batches available.</p>}
        {showArchivedBatches && <section className="archived-batch-panel"><h3>Archived in the last 30 days</h3><p className="small-muted">A batch disappears from this list automatically after 30 days. Restore is available until then.</p>
          {archivedBatches.length ? <div className="cards">{archivedBatches.map(b=><article key={b.id}><h3>{b.name}</h3><p>{b.subject}</p><p>Archived: {new Date(b.archived_at).toLocaleString()}</p><p><b>Restore deadline:</b> {new Date(new Date(b.archived_at).getTime()+30*24*60*60*1000).toLocaleDateString()}</p><div className="inline-actions"><button type="button" className="primary" disabled={loading} onClick={()=>restoreArchivedBatch(b)}>Restore Batch</button>{isStaff && <button type="button" onClick={()=>openBatchStudents(b)}>See Students</button>}</div></article>)}</div> : <p>No batches archived in the last 30 days.</p>}
        </section>}

      </>}

      {tab==="User Management" && (isAdmin || profile.role==="teacher") && <>
        <h3>Create Student / Teacher Account</h3>
        <form onSubmit={createUser}>
          {isAdmin && <label>Account type<select value={userForm.role} onChange={e=>setUserForm({...userForm,role:e.target.value,batch_ids:[]})}>
            <option value="student">Student</option><option value="teacher">Teacher</option>
          </select></label>}
          {!isAdmin && <p className="small-muted">Teacher accounts can create student accounts only in batches assigned to them.</p>}
          <label>Full name<input value={userForm.full_name} onChange={e=>setUserForm({...userForm,full_name:e.target.value})} required /></label>
          <label>Address<input value={userForm.address} onChange={e=>setUserForm({...userForm,address:e.target.value})} required /></label>
          <label>Email<input type="email" value={userForm.email} onChange={e=>setUserForm({...userForm,email:e.target.value})} required /></label>
          <label>Temporary password (minimum 8 characters)<input type="password" minLength="8" value={userForm.password} onChange={e=>setUserForm({...userForm,password:e.target.value})} required /></label>
          <label>Assign batch(es)</label>
          <div className="batch-check-grid">{batches.map(b=><label className="batch-check" key={b.id}><input type="checkbox" checked={userForm.batch_ids.includes(b.id)} onChange={()=>toggleBatch(b.id)} />{b.name} — {b.subject}</label>)}</div>
          <button className="primary" disabled={loading || !batches.length}>Create Account</button>
        </form>
        <p className="small-muted">Student account: the system creates a ₹50 registration payment request. The student must log in, pay using the academy QR, and upload the screenshot with UTR. LMS access starts only after Admin approves the payment. Teacher accounts are created as approved and do not pay the registration fee.</p>
      </>}

      {tab==="Admissions" && isAdmin && <>
        <h3>Pending Registration & Course Payments</h3>
        {adminPayments.length ? adminPayments.map(payment=><article className="payment-review-card" key={payment.id}>
          <b>{payment.student?.full_name || "Student"}</b>
          <p>Roll No.: {payment.student?.roll_no || "Not assigned"} · {payment.student?.address || "Address not added"}</p>
          <p><b>Purpose:</b> {payment.purpose === "registration" ? "Registration Fee" : "Course Fee"}</p>
          <p><b>Amount:</b> ₹{Number(payment.amount).toFixed(2)} · <b>UTR:</b> {payment.utr_number || "Not supplied"}</p>
          <p><b>Submitted:</b> {payment.submitted_at ? new Date(payment.submitted_at).toLocaleString() : "—"}</p>
          {paymentProofUrls[payment.id] ? <a href={paymentProofUrls[payment.id]} target="_blank" rel="noreferrer"><img
              className="payment-proof-preview"
              src={paymentProofUrls[payment.id]}
              alt="Student payment proof"
              loading="lazy"
              style={{
                display: "block",
                width: "100%",
                maxWidth: "320px",
                maxHeight: "220px",
                height: "auto",
                objectFit: "contain",
                objectPosition: "left center",
                borderRadius: "10px",
                border: "1px solid #e5e7eb",
                background: "#f8fafc",
                margin: "12px 0"
              }}
            /></a> : <p className="small-muted">Screenshot is unavailable or could not be opened.</p>}
          <div className="inline-actions"><button className="primary" disabled={loading || !paymentProofUrls[payment.id]} onClick={()=>reviewPayment(payment.id,"approved")}>Approve Payment</button><button className="danger" disabled={loading} onClick={()=>{setRejectionTarget(payment);setRejectionReason("");}}>Reject Payment</button></div>
        </article>) : <p className="empty-attendance">No pending payments.</p>}
        <h3>Legacy Course Applications</h3>
        {courseApplications.length ? courseApplications.map(application=><article key={application.id}><b>{application.student?.full_name || "Student"}</b><p>Course: {application.course?.name || "Course"}</p><p className="small-muted">These applications were created before course-payment integration. Review payment requests above for new applications.</p></article>) : <p className="empty-attendance">No legacy course applications.</p>}
      </>} 

      {rejectionTarget && isAdmin && <div
        role="presentation"
        onClick={(e)=>{ if(e.target===e.currentTarget){setRejectionTarget(null);setRejectionReason("");} }}
        style={{
          position:"fixed", inset:0, zIndex:2147483000,
          display:"flex", alignItems:"center", justifyContent:"center",
          padding:"16px", boxSizing:"border-box",
          background:"rgba(15,23,42,.72)", overflowY:"auto",
          WebkitOverflowScrolling:"touch"
        }}
      >
        <section
          role="dialog" aria-modal="true" aria-labelledby="rejection-dialog-title"
          style={{
            width:"100%", maxWidth:"480px", maxHeight:"calc(100dvh - 32px)",
            overflowY:"auto", boxSizing:"border-box",
            background:"#ffffff", color:"#172033", borderRadius:"14px",
            padding:"20px", boxShadow:"0 20px 60px rgba(0,0,0,.3)",
            margin:"auto"
          }}
        >
          <h3 id="rejection-dialog-title" style={{margin:"0 0 10px",fontSize:"20px"}}>Rejection Reason</h3>
          <p style={{lineHeight:1.5,margin:"0 0 16px"}}>
            Enter the reason for rejecting {rejectionTarget.student?.full_name || "this payment"}'s {rejectionTarget.purpose === "registration" ? "registration payment" : "course payment"}.
          </p>
          <form onSubmit={e=>{e.preventDefault();reviewPayment(rejectionTarget.id,"rejected",rejectionReason);}}>
            <label style={{display:"block",fontWeight:600,marginBottom:"8px"}} htmlFor="payment-rejection-reason">Reason</label>
            <textarea
              id="payment-rejection-reason" rows={5} value={rejectionReason}
              onChange={e=>setRejectionReason(e.target.value)}
              required minLength={3} maxLength={1000}
              placeholder="Write a clear reason for rejection..."
              autoFocus
              style={{
                display:"block", width:"100%", minHeight:"120px",
                boxSizing:"border-box", padding:"12px", margin:"0 0 16px",
                border:"1px solid #cbd5e1", borderRadius:"9px",
                background:"#fff", color:"#172033", fontSize:"16px",
                lineHeight:1.5, resize:"vertical", WebkitAppearance:"none"
              }}
            />
            <div style={{display:"flex",flexWrap:"wrap",gap:"10px"}}>
              <button type="submit" className="danger" disabled={loading || rejectionReason.trim().length<3}
                style={{minHeight:"44px",flex:"1 1 160px",padding:"10px 14px"}}>
                {loading ? "Submitting..." : "Confirm Reject"}
              </button>
              <button type="button" onClick={()=>{setRejectionTarget(null);setRejectionReason("");}}
                style={{minHeight:"44px",flex:"1 1 100px",padding:"10px 14px"}}>
                Cancel
              </button>
            </div>
            <p style={{fontSize:"12px",color:"#64748b",margin:"12px 0 0"}}>A reason of at least 3 characters is required.</p>
          </form>
        </section>
      </div>}

      {tab==="Rejected Candidates" && isAdmin && <>
        <h3>Rejected Candidates & Refund Requests</h3>
        {rejectedPayments.length ? rejectedPayments.map(payment=><article className="payment-review-card" key={payment.id}>
          <b>{payment.student?.full_name || "Student"}</b>
          <p>Roll No.: {payment.student?.roll_no || "—"} · {payment.student?.address || "—"}</p>
          <p><b>Payment:</b> {payment.purpose === "registration" ? "Registration Fee" : "Course Fee"}</p>
          {payment.purpose === "course" && <p><b>Rejected course:</b> {payment.course?.name || "Course details unavailable"} · <b>Refund fee:</b> ₹{Number(payment.amount).toFixed(2)} · {(payment.course?.class_days || []).join(", ")} · {payment.course?.start_time?.slice(0,5) || ""}–{payment.course?.end_time?.slice(0,5) || ""}</p>}
          {payment.purpose === "registration" && <p><b>Refund fee:</b> ₹{Number(payment.amount).toFixed(2)}</p>}
          <p><b>UTR:</b> {payment.utr_number || "—"}</p><p className="payment-status-rejected"><b>Rejection Reason:</b> {payment.rejection_reason || "No reason was saved for this older rejection."}</p>
          {refundQrUrls[payment.id] ? <a href={refundQrUrls[payment.id]} target="_blank" rel="noreferrer"><img className="payment-proof-preview" src={refundQrUrls[payment.id]} alt="Student refund UPI QR" /></a> : <p className="small-muted">{payment.refund_qr_path ? "Refund QR could not be loaded." : "Waiting for student to upload refund QR."}</p>}
          {payment.refund_qr_path && <button className="primary" disabled={loading} onClick={()=>markRefundReturned(payment.id)}>Payment Returned</button>}
        </article>) : <p>No rejected payments.</p>}
      </>}
      {tab==="Refunded" && isAdmin && <>
        <h3>Refunded Payment History</h3>
        {returnedPayments.length ? returnedPayments.map(payment=><article className="payment-review-card" key={payment.id}>
          <b>{payment.student?.full_name || "Student"}</b>
          <p>{payment.purpose === "registration" ? "Registration Fee" : "Course Fee"} · ₹{Number(payment.amount).toFixed(2)}</p>
          {payment.purpose === "course" && <p><b>Course:</b> {payment.course?.name || "Course details unavailable"} · {(payment.course?.class_days || []).join(", ")} · {payment.course?.start_time?.slice(0,5) || ""}–{payment.course?.end_time?.slice(0,5) || ""}</p>}
          <p>Refund returned: {payment.refund_returned_at ? new Date(payment.refund_returned_at).toLocaleString() : "—"}</p>
        </article>) : <p>No returned payments yet.</p>}
      </>}

      {tab==="Teachers" && isAdmin && <>
        <div className="teacher-directory-heading">
          <div><h3>Teachers Directory</h3><p className="small-muted">Manage teaching assignments and view students by batch.</p></div>
          <span className="teacher-count-pill">{teacherCards.length} {teacherCards.length === 1 ? "Teacher" : "Teachers"}</span>
        </div>
        {teachersBusy ? <p className="small-muted">Loading teachers...</p> : teacherCards.length ? <div className="teacher-directory-grid">
          {teacherCards.map(teacher => {
            const expanded = expandedTeacherId === teacher.id;
            return <article className="teacher-directory-card" key={teacher.id}>
              <div className="teacher-card-main">
                <div className="teacher-card-avatar">
                  <img src={teacher.photo_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(teacher.full_name || "Teacher")}&background=e9eef7&color=17233d&size=160`} alt={`${teacher.full_name} profile`} />
                </div>
                <div className="teacher-card-identity">
                  <div className="teacher-card-name-row"><h3>{teacher.full_name}</h3><span className="teacher-status-chip">{teacher.approval_status || "approved"}</span></div>
                  <p>{teacher.address || "Address not added"}</p>
                  {teacher.mobile && <span className="teacher-card-mobile">{teacher.mobile}</span>}
                  <span className="teacher-card-roll">Teacher Roll No. {teacher.roll_no || "Not assigned"}</span>
                </div>
              </div>
              <div className="teacher-card-footer">
                <div><strong>{teacher.batches.length}</strong><span>Assigned batches</span></div>
                <button type="button" className="teacher-batches-toggle" aria-expanded={expanded} onClick={() => setExpandedTeacherId(expanded ? null : teacher.id)}>{expanded ? "Hide Batches" : "See Batches"}<span aria-hidden="true">{expanded ? "−" : "+"}</span></button>
              </div>
              {expanded && <div className="teacher-batch-list">
                {teacher.batches.length ? teacher.batches.map(batch => <section className="teacher-batch-card" key={batch.id}>
                  <div className="teacher-batch-copy"><h4>{batch.name}</h4><p>{batch.subject || "Subject not added"}</p><span>{(batch.class_days || []).join(", ") || "Days not set"} · {batch.start_time?.slice(0,5) || "--:--"}–{batch.end_time?.slice(0,5) || "--:--"}</span></div>
                  <div className="teacher-batch-action"><span><strong>{batch.student_count}</strong> students</span><button type="button" onClick={() => openBatchStudents(batch)}>See Students</button></div>
                </section>) : <p className="teacher-no-batches">No batches assigned to this teacher yet.</p>}
              </div>}
            </article>;
          })}
        </div> : <p className="student-empty-result">No teachers found.</p>}
      </>}

      {batchStudentsTarget && <div className="student-modal-backdrop" onClick={(event)=>{if(event.target===event.currentTarget){setBatchStudentsTarget(null);setBatchStudents([]);}}}><div className="student-edit-modal batch-students-modal" role="dialog" aria-modal="true" aria-labelledby="batch-students-title"><h3 id="batch-students-title">Students in {batchStudentsTarget.name}</h3><p className="small-muted">{batchStudentsBusy ? "Loading student list…" : `${batchStudents.length} enrolled student(s)`}</p>
        {batchStudentsBusy ? <p>Loading students...</p> : batchStudents.length ? <div className="batch-student-list">{batchStudents.map(student=><div className="batch-student-row" key={student.id}><img src={student.photo_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(student.full_name || "Student")}&background=e8edf5&color=17233d&size=80`} alt=""/><div><b>{student.full_name}</b><span>Roll No.: {student.roll_no || "Not assigned"}</span><span>{student.address || "Address not added"}</span></div><span className="student-approval">{student.approval_status || "approved"}</span></div>)}</div> : <p>No students are currently enrolled in this batch.</p>}
        <div className="inline-actions"><button type="button" onClick={()=>{setBatchStudentsTarget(null);setBatchStudents([]);}}>Close</button></div>
      </div></div>}
      {tab==="Students" && (isAdmin || profile.role==="teacher") && <>
        <div className="student-heading-row">
          <div><h3>{isAdmin?"Registered Students":"Students in My Assigned Batches"}</h3><p className="small-muted">Search by roll number to find and highlight a student.</p></div>
          <label className="student-roll-search">Search by Roll No.<input value={studentSearch} onChange={e=>setStudentSearch(e.target.value)} placeholder="Enter roll number" /></label>
        </div>
        <div className="student-list-scroll">
          <div className="student-cards-grid">
            {filteredStudents.length ? filteredStudents.map(s=>{
              const isMatch = Boolean(searchValue) && String(s.roll_no || "").trim().toLowerCase() === searchValue;
              return <article id={`student-card-${s.id}`} className={`student-profile-card ${isMatch?"student-card-highlight":""}`} key={s.id}>
                <div className="student-photo-wrap">
                  <img className="student-profile-photo" src={s.photo_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(s.full_name || "Student")}&background=e8edf5&color=17233d&size=160`} alt={`${s.full_name} profile`} />
                  {isAdmin && <label className="photo-edit-pen" title="Change student photo">✎<input type="file" accept="image/*" disabled={photoBusy} onChange={e=>{const file=e.target.files?.[0]; if(file) changeStudentPhoto(s,file); e.target.value="";}} /></label>}
                </div>
                <div className="student-profile-info"><h3>{s.full_name}</h3><p>{s.address || "Address not added"}</p>
                  <span className="student-roll-number">Roll No.: {s.roll_no || "Not assigned"}</span>
                  <span className="student-approval">Approval: {s.approval_status || "approved"}</span>
                  <div className="student-batch-tags"><b>Batch:</b> {(studentBatchMap[s.id] || []).length ? studentBatchMap[s.id].map(name=><span key={name}>{name}</span>) : <em>Not assigned</em>}</div>
                </div>
                {isAdmin && <div className="student-card-actions">
                  <button type="button" onClick={()=>openStudentEdit(s)}>Edit Details</button>
                  <button type="button" onClick={()=>{setTransferStudent(s);setTransferBatch("");}}>Transfer Batch</button>
                  <button type="button" className="danger" disabled={loading} onClick={()=>{setLeaveStudent(s);setLeaveBatch("");}}>Leave Batch</button>
                </div>}
              </article>;
            }) : <p className="student-empty-result">{searchValue?"No student found with this roll number.":"Student list is empty."}</p>}
          </div>
        </div>
        {editingStudent && <div className="student-modal-backdrop"><form className="student-edit-modal" onSubmit={saveStudentEdit}>
          <h3>Edit Student Details</h3><label>Full name<input value={editForm.full_name} onChange={e=>setEditForm({...editForm,full_name:e.target.value})} required /></label>
          <label>Address<textarea value={editForm.address} onChange={e=>setEditForm({...editForm,address:e.target.value})} /></label>
          <p className="small-muted">To change the photo, use the pen icon beside the student photo.</p>
          <div className="inline-actions"><button className="primary" disabled={loading}>Save Changes</button><button type="button" onClick={()=>setEditingStudent(null)}>Cancel</button></div>
        </form></div>}

        {leaveStudent && <div className="student-modal-backdrop"><div className="student-edit-modal">
          <h3>Remove {leaveStudent.full_name} from a Batch</h3>
          <p className="small-muted">Only the selected batch enrollment will be removed. The student's account, roll number, course application and other batch enrollments will remain unchanged.</p>
          <label>Select batch<select value={leaveBatch} onChange={e=>setLeaveBatch(e.target.value)}><option value="">Choose batch</option>{batches.filter(batch => (studentBatchMap[leaveStudent.id] || []).includes(batch.name)).map(batch=><option key={batch.id} value={batch.id}>{batch.name} — {batch.subject}</option>)}</select></label>
          <div className="inline-actions"><button type="button" className="primary" disabled={loading || !leaveBatch} onClick={leaveStudentFromBatch}>Confirm Leave</button><button type="button" onClick={()=>{setLeaveStudent(null);setLeaveBatch("");}}>Cancel</button></div>
        </div></div>}
        {transferStudent && <div className="student-modal-backdrop"><div className="student-edit-modal">
          <h3>Transfer {transferStudent.full_name}</h3><label>New batch<select value={transferBatch} onChange={e=>setTransferBatch(e.target.value)}><option value="">Choose batch</option>{batches.map(batch=><option key={batch.id} value={batch.id}>{batch.name} — {batch.subject}</option>)}</select></label>
          <p className="small-muted">This replaces the student's current batch enrolments with the selected batch.</p>
          <div className="inline-actions"><button className="primary" disabled={loading || !transferBatch} onClick={saveBatchTransfer}>Confirm Transfer</button><button onClick={()=>setTransferStudent(null)}>Cancel</button></div>
        </div></div>}
      </>}

      {tab==="Attendance" && isStaff && <>
        <div className="form-grid">
          <label>Select batch<select value={selectedBatch} onChange={e=>setSelectedBatch(e.target.value)}><option value="">Choose batch</option>{batches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label>Class date<input type="date" value={classDate} onChange={e=>setClassDate(e.target.value)} /></label>
        </div>
        {students.length>0 && <div className="attendance-table-wrap"><table className="attendance-table">
          <thead><tr><th className="name-col">Student Name</th><th className="status-col">Present (P)</th><th className="status-col">Absent (A)</th></tr></thead>
          <tbody>{students.map(s=>{const status=attendance[s.id]||"absent";return <tr key={s.id}>
            <td className="student-name-cell">{s.full_name}</td>
            <td className="status-cell"><button type="button" aria-pressed={status==="present"} className={`attendance-choice present-choice ${status==="present"?"chosen":""}`} onClick={()=>setAttendance(old=>({...old,[s.id]:"present"}))}>P</button></td>
            <td className="status-cell"><button type="button" aria-pressed={status==="absent"} className={`attendance-choice absent-choice ${status==="absent"?"chosen":""}`} onClick={()=>setAttendance(old=>({...old,[s.id]:"absent"}))}>A</button></td>
          </tr>;})}</tbody>
        </table></div>}
        <div className="attendance-actions"><span>{students.length} students in this batch</span><button className="primary" onClick={saveAttendance} disabled={loading||!students.length}>{loading?"Saving...":"Save Attendance"}</button></div>
        {!students.length && <p className="empty-attendance">No enrolled students found in this batch.</p>}
      </>}

      {tab==="Live Class" && (() => {
        const liveBatch=batches.find(b=>b.id===selectedBatch);
        const dateValue=classDate||today();
        const [year,month,day]=dateValue.split("-").map(Number);
        const [startHour,startMinute]=(liveBatch?.start_time||"00:00").slice(0,5).split(":").map(Number);
        const classStart=new Date(year,month-1,day,startHour,startMinute,0,0);
        const joinOpens=new Date(classStart.getTime()-5*60000);
        const dayNames=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
        const scheduledDays=Array.isArray(liveBatch?.class_days)?liveBatch.class_days:[];
        const dayIsScheduled=scheduledDays.length===0||scheduledDays.some(d=>String(d).slice(0,3).toLowerCase()===dayNames[classStart.getDay()].toLowerCase());
        const isJoinTime=Boolean(liveBatch)&&dayIsScheduled&&liveClock>=joinOpens;
        const minutesUntil=Math.max(0,Math.ceil((joinOpens-liveClock)/60000));
        const roomId=liveBatch?`LakshyaAcademy-${liveBatch.id.replace(/-/g,"")}-${dateValue.replace(/-/g,"")}`:"";
        const roomUrl=roomId?`https://meet.jit.si/${roomId}#config.prejoinPageEnabled=true&config.startWithAudioMuted=true&config.startWithVideoMuted=false`:"";
        return <div className="live-class-panel">
          <div className="live-class-heading"><div><span className="live-kicker">ONLINE CLASSROOM</span><h3>Live Class</h3><p>Join your scheduled classroom for a live lesson.</p></div><span className={`live-status ${isJoinTime?"live-status-ready":"live-status-wait"}`}>{isJoinTime?"JOIN AVAILABLE":"SCHEDULED"}</span></div>
          <div className="live-controls-grid">
            <label>Select batch<select value={selectedBatch} onChange={e=>setSelectedBatch(e.target.value)}><option value="">Choose batch</option>{batches.map(b=><option key={b.id} value={b.id}>{b.name} — {b.subject}</option>)}</select></label>
            <label>Class date<input type="date" value={classDate} onChange={e=>setClassDate(e.target.value)} /></label>
          </div>
          {liveBatch?<><div className="live-class-details">
            <div><span>Batch</span><strong>{liveBatch.name}</strong></div><div><span>Subject</span><strong>{liveBatch.subject||"All subjects"}</strong></div>
            <div><span>Class days</span><strong>{scheduledDays.join(", ")||"Not specified"}</strong></div><div><span>Class time</span><strong>{liveBatch.start_time?.slice(0,5)} – {liveBatch.end_time?.slice(0,5)}</strong></div>
          </div>
          {!dayIsScheduled?<p className="live-info-message">No class scheduled for this day.</p>:liveClock<joinOpens?<p className="live-info-message">Join opens in approximately {minutesUntil} minutes.</p>:<p className="live-ready-message">Classroom is open. No automatic class-end cutoff is applied.</p>}
          <button className="primary live-join-button" disabled={!isJoinTime} onClick={()=>window.open(roomUrl,"_blank","noopener,noreferrer")}>{isAdmin?"Start Live Class":"Join Live Class"}</button>
          <p className="live-small-note">Public Jitsi rooms are not private or academy-authenticated. Strict participant control requires authenticated meeting infrastructure.</p>
          </>:<p className="empty-attendance">No batch available.</p>}
        </div>;
      })()}

      {["Notes","Tests","Fees"].includes(tab) && <p>{tab} module is planned for the next development phase.</p>}
      {msg && <p className="notice" role="status">{msg}</p>}
    </section></main>
    <style>{`
      .teacher-directory-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin:26px 0 18px}
      .teacher-directory-heading h3{margin:0 0 6px;font-size:21px;color:#17233d}
      .teacher-count-pill{border:1px solid #dce3ef;background:#f5f7fb;border-radius:999px;padding:8px 14px;font-size:13px;font-weight:700;color:#334155;white-space:nowrap}
      .teacher-directory-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,390px),1fr));gap:18px}
      .teacher-directory-card{min-width:0;background:#fff;border:1px solid #e3e8f0;border-radius:18px;padding:20px;box-shadow:0 5px 20px rgba(25,42,70,.055);transition:box-shadow .2s,border-color .2s}
      .teacher-directory-card:hover{border-color:#cbd5e1;box-shadow:0 10px 28px rgba(25,42,70,.09)}
      .teacher-card-main{display:flex;align-items:center;gap:16px;min-width:0}
      .teacher-card-avatar{width:76px;height:76px;flex:0 0 76px;border-radius:18px;overflow:hidden;background:#edf1f7;border:1px solid #e2e8f0}
      .teacher-card-avatar img{width:100%;height:100%;object-fit:cover;display:block}
      .teacher-card-identity{min-width:0;display:flex;flex-direction:column;gap:5px}
      .teacher-card-name-row{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
      .teacher-card-name-row h3{margin:0;font-size:18px;line-height:1.25;color:#17233d}
      .teacher-status-chip{font-size:11px;font-weight:700;text-transform:capitalize;color:#18734a;background:#eaf7ef;border:1px solid #ccebd7;border-radius:999px;padding:4px 8px}
      .teacher-card-identity p{margin:0;color:#64748b;font-size:13px}
      .teacher-card-mobile,.teacher-card-roll{font-size:12px;color:#475569}
      .teacher-card-roll{font-weight:700;color:#b32643;letter-spacing:.2px}
      .teacher-card-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid #edf0f5;margin-top:18px;padding-top:15px}
      .teacher-card-footer>div{display:flex;flex-direction:column;gap:2px}.teacher-card-footer>div strong{font-size:20px;color:#17233d}.teacher-card-footer>div span{font-size:12px;color:#64748b}
      .teacher-batches-toggle{border:1px solid #d5ddeb;background:#f7f9fc;color:#1e293b;border-radius:10px;padding:9px 13px;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:10px}.teacher-batches-toggle:hover{background:#edf2f8;border-color:#bac7d8}
      .teacher-batches-toggle span{font-size:18px;line-height:12px}
      .teacher-batch-list{display:grid;gap:10px;margin-top:15px}
      .teacher-batch-card{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px;border:1px solid #e5eaf1;border-radius:13px;background:#fafbfd;min-width:0}
      .teacher-batch-copy{min-width:0;display:flex;flex-direction:column;gap:4px}.teacher-batch-copy h4{margin:0;font-size:14px;color:#17233d}.teacher-batch-copy p{margin:0;color:#475569;font-size:12px}.teacher-batch-copy span{font-size:11px;color:#64748b;line-height:1.45}
      .teacher-batch-action{display:flex;flex-direction:column;align-items:flex-end;gap:8px;flex:0 0 auto}.teacher-batch-action>span{font-size:12px;color:#64748b}.teacher-batch-action>span strong{color:#17233d}.teacher-batch-action button{border:0;background:#172b4d;color:#fff;border-radius:9px;padding:8px 11px;font-size:12px;font-weight:700;cursor:pointer}.teacher-batch-action button:hover{background:#243e68}
      .teacher-no-batches{margin:0;padding:14px;background:#f8fafc;border-radius:10px;color:#64748b;font-size:13px}
      .batch-students-modal{max-height:82vh;overflow:auto}.student-modal-backdrop{z-index:1000}
      @media(max-width:520px){.teacher-directory-heading{align-items:flex-start}.teacher-directory-card{padding:15px}.teacher-card-avatar{width:62px;height:62px;flex-basis:62px;border-radius:15px}.teacher-batch-card{align-items:flex-start;flex-direction:column}.teacher-batch-action{width:100%;flex-direction:row;align-items:center;justify-content:space-between}}
    `}</style>
    <footer>Lakshya Competitive Academy · LMS</footer>
  </>;
}
