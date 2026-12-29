import React, { useEffect, useState, useCallback } from "react";
import { createClient } from "@supabase/supabase-js";
import "./style.css";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const sb = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tab, setTab] = useState("Overview");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const [batches, setBatches] = useState([]);
  const [allStudents, setAllStudents] = useState([]);
  const [students, setStudents] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState("");
  const [classDate, setClassDate] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; });
  const [attendance, setAttendance] = useState({});
  const [liveClock, setLiveClock] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setLiveClock(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  const [newName, setNewName] = useState("");
  const [subject, setSubject] = useState("");
  const [days, setDays] = useState("Mon, Wed, Fri");
  const [startTime, setStartTime] = useState("19:00");
  const [endTime, setEndTime] = useState("20:00");

  const loadProfile = useCallback(async (userId) => {
    const { data, error } = await sb.from("profiles")
      .select("id, full_name, role").eq("id", userId).single();
    if (error) {
      setProfile(null);
      setMsg("Profile load error: " + error.message);
      return;
    }
    setProfile(data);
    setMsg("");
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    const { data: batchData, error: batchError } = await sb
      .from("batches").select("*").order("name");
    if (batchError) {
      setMsg("Batch load error: " + batchError.message);
      setLoading(false);
      return;
    }

    let visible = batchData || [];
    if (profile.role === "student") {
      const { data: enrolled, error } = await sb.from("enrollments")
        .select("batch_id").eq("student_id", profile.id);
      if (error) {
        setMsg("Enrollment load error: " + error.message);
        setLoading(false);
        return;
      }
      const ids = (enrolled || []).map((x) => x.batch_id);
      visible = visible.filter((x) => ids.includes(x.id));
    }
    setBatches(visible);
    setSelectedBatch((old) => visible.some((x) => x.id === old) ? old : (visible[0]?.id || ""));

    if (profile.role === "admin") {
      const { data, error } = await sb.from("profiles")
        .select("id, full_name").eq("role", "student").order("full_name");
      if (error) setMsg("Student list error: " + error.message);
      else setAllStudents(data || []);
    }
    setLoading(false);
  }, [profile]);

  const loadAttendance = useCallback(async () => {
    if (profile?.role !== "admin" || !selectedBatch) {
      setStudents([]);
      setAttendance({});
      return;
    }
    const { data: enrolled, error } = await sb.from("enrollments")
      .select("student_id").eq("batch_id", selectedBatch);
    if (error) {
      setMsg("Enrollment error: " + error.message);
      return;
    }
    const ids = (enrolled || []).map((x) => x.student_id);
    if (!ids.length) {
      setStudents([]);
      setAttendance({});
      return;
    }
    const { data: people, error: peopleError } = await sb.from("profiles")
      .select("id, full_name").in("id", ids).order("full_name");
    if (peopleError) {
      setMsg("Student load error: " + peopleError.message);
      return;
    }
    setStudents(people || []);
    const { data: records, error: attendanceError } = await sb.from("attendance")
      .select("student_id, status").eq("batch_id", selectedBatch).eq("class_date", classDate);
    if (attendanceError) {
      setMsg("Attendance load error: " + attendanceError.message);
      return;
    }
    const map = {};
    (records || []).forEach((x) => { map[x.student_id] = x.status; });
    setAttendance(map);
  }, [profile, selectedBatch, classDate]);

  useEffect(() => {
    if (!sb) return;
    let active = true;
    sb.auth.getSession().then(({ data }) => { if (active) setSession(data.session); });
    const { data: { subscription } } = sb.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (session?.user?.id) loadProfile(session.user.id);
    else {
      setProfile(null); setBatches([]); setAllStudents([]); setStudents([]);
    }
  }, [session, loadProfile]);

  useEffect(() => { if (profile) loadDashboard(); }, [profile, loadDashboard]);
  useEffect(() => { if (profile?.role === "admin") loadAttendance(); }, [profile, selectedBatch, classDate, loadAttendance]);

  async function login(e) {
    e.preventDefault();
    setLoading(true);
    const { error } = await sb.auth.signInWithPassword({ email, password });
    setLoading(false);
    setMsg(error ? error.message : "Login successful.");
  }

  async function logout() {
    await sb.auth.signOut();
    setSession(null); setProfile(null);
  }

  async function createBatch(e) {
    e.preventDefault();
    if (profile?.role !== "admin") return;
    setLoading(true);
    const { data, error } = await sb.from("batches").insert({
      name: newName.trim(), subject: subject.trim(),
      class_days: days.split(",").map((x) => x.trim()).filter(Boolean),
      start_time: startTime, end_time: endTime, active: true
    }).select().single();
    setLoading(false);
    if (error) { setMsg("Batch creation failed: " + error.message); return; }
    setNewName(""); setSubject(""); setMsg("Batch created successfully.");
    await loadDashboard();
    setSelectedBatch(data.id);
  }

  async function saveAttendance() {
    if (profile?.role !== "admin" || !selectedBatch) return;
    if (!students.length) { setMsg("No students enrolled in this batch."); return; }
    const rows = students.map((student) => ({
      batch_id: selectedBatch, student_id: student.id, class_date: classDate,
      status: attendance[student.id] || "absent", marked_by: profile.id
    }));
    setLoading(true);
    const { error } = await sb.from("attendance").upsert(rows, {
      onConflict: "batch_id,student_id,class_date"
    });
    setLoading(false);
    setMsg(error ? "Attendance error: " + error.message : "Attendance saved.");
  }

  if (!sb) return <main className="panel"><h2>Supabase configuration missing</h2><p>Check .env.local.</p></main>;

  if (!session) return <>
    <header><b>🎯 LAKSHYA LMS</b><span>Learn • Practice • Achieve</span></header>
    <main><section className="hero">
      <h1>Academy Management</h1><p>Live classes · Attendance · Notes · Tests</p>
      <form onSubmit={login}>
        <h2>Login</h2>
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="primary" disabled={loading}>{loading ? "Please wait..." : "Sign in"}</button>
      </form>
      {msg && <p className="notice">{msg}</p>}
    </section></main><footer>Lakshya Competitive Academy</footer>
  </>;

  if (loading && !profile) return <main className="panel">Loading account...</main>;
  if (!profile) return <main className="panel"><h2>Profile not found</h2><p>{msg || "Ask admin to create your profile."}</p><button onClick={logout}>Logout</button></main>;

  const nav = profile.role === "admin"
    ? ["Overview", "Batches", "Students", "Attendance", "Live Class", "Notes", "Tests", "Fees"]
    : ["Overview", "Batches", "Live Class", "Notes", "Tests"];

  return <>
    <header><b>🎯 LAKSHYA LMS</b><span>Learn • Practice • Achieve</span></header>
    <main><section className="panel">
      <div className="dashboard-top"><div><h2>Welcome, {profile.full_name}</h2><p>Account: {profile.role}</p></div><button onClick={logout}>Logout</button></div>
      <nav className="dashboard-nav">{nav.map((item) => <button key={item} className={tab === item ? "active-tab" : ""} onClick={() => { setTab(item); setMsg(""); }}>{item}</button>)}</nav>
      <h2>{tab}</h2>

      {tab === "Overview" && <>
        <h3>{profile.role === "admin" ? "Academy Overview" : "My Classes"}</h3>
        <div className="cards"><article><strong>{batches.length}</strong><span>{profile.role === "admin" ? "Total Batches" : "My Batches"}</span></article>
        {profile.role === "admin" && <article><strong>{allStudents.length}</strong><span>Registered Students</span></article>}</div>
        {batches.length ? <div className="cards">{batches.map((b) => <article key={b.id}><h3>{b.name}</h3><p><b>Subject:</b> {b.subject}</p><p><b>Days:</b> {(b.class_days || []).join(", ")}</p><p><b>Time:</b> {b.start_time?.slice(0,5)} – {b.end_time?.slice(0,5)}</p></article>)}</div> : <p>{profile.role === "student" ? "You are not enrolled in any batch yet." : "Create your first batch."}</p>}
      </>}

      {tab === "Batches" && <>
        {profile.role === "admin" && <form className="form-grid" onSubmit={createBatch}>
          <h3 className="form-heading">Create New Batch</h3>
          <label>Batch name<input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. A1" required /></label>
          <label>Subject<input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Mathematics" required /></label>
          <label>Class days<input value={days} onChange={(e) => setDays(e.target.value)} /></label>
          <label>Start time<input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} /></label>
          <label>End time<input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} /></label>
          <button className="primary" disabled={loading}>Create Batch</button>
        </form>}
        <h3>Available Batches</h3><div className="cards">{batches.map((b) => <article key={b.id}><h3>{b.name}</h3><p>{b.subject}</p><p>{(b.class_days || []).join(", ")}</p><p>{b.start_time?.slice(0,5)} – {b.end_time?.slice(0,5)}</p></article>)}</div>
        {!batches.length && <p>No batches available.</p>}
      </>}

      {tab === "Students" && profile.role === "admin" && <>
        <h3>Registered Students</h3>
        {allStudents.length ? (
          <div className="student-list">
            {allStudents.map((student) => (
              <article key={student.id}>
                <b>{student.full_name}</b>
                <span>Student account</span>
              </article>
            ))}
          </div>
        ) : (
          <p>No student accounts found.</p>
        )}
      </>}

      {tab === "Attendance" && profile.role === "admin" && <>
        <div className="form-grid"><label>Select batch<select value={selectedBatch} onChange={(e) => setSelectedBatch(e.target.value)}><option value="">Choose batch</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label>Class date<input type="date" value={classDate} onChange={(e) => setClassDate(e.target.value)} /></label></div>
        {students.length > 0 && <div className="attendance-table-wrap">
          <table className="attendance-table">
            <thead><tr><th className="name-col">Student Name</th><th className="status-col">Present (P)</th><th className="status-col">Absent (A)</th></tr></thead>
            <tbody>{students.map((s) => {
              const status = attendance[s.id] || "absent";
              return <tr key={s.id}>
                <td className="student-name-cell">{s.full_name}</td>
                <td className="status-cell"><button type="button" aria-label={`Mark ${s.full_name} present`} aria-pressed={status === "present"} className={`attendance-choice present-choice ${status === "present" ? "chosen" : ""}`} onClick={() => setAttendance((old) => ({...old, [s.id]: "present"}))}>P</button></td>
                <td className="status-cell"><button type="button" aria-label={`Mark ${s.full_name} absent`} aria-pressed={status === "absent"} className={`attendance-choice absent-choice ${status === "absent" ? "chosen" : ""}`} onClick={() => setAttendance((old) => ({...old, [s.id]: "absent"}))}>A</button></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
        <div className="attendance-actions"><span>{students.length} student{students.length === 1 ? "" : "s"} in this batch</span><button className="primary" onClick={saveAttendance} disabled={loading || !students.length}>{loading ? "Saving..." : "Save Attendance"}</button></div>
        {!students.length && <p className="empty-attendance">No students enrolled in this batch. Select another batch or enroll students first.</p>}
      </>}

      {tab === "Live Class" && (() => {
        const liveBatch = batches.find((b) => b.id === selectedBatch);
        const dateValue = classDate || new Date().toLocaleDateString("en-CA");
        const [year, month, day] = dateValue.split("-").map(Number);
        const [startHour, startMinute] = (liveBatch?.start_time || "00:00").slice(0, 5).split(":").map(Number);
        const classStart = new Date(year, month - 1, day, startHour, startMinute, 0, 0);
        // No fixed class-end cutoff: the room remains joinable after the scheduled start.
        // The batch's end_time is shown as timetable information only.
        const joinOpens = new Date(classStart.getTime() - 5 * 60 * 1000);
        const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        const scheduledDays = Array.isArray(liveBatch?.class_days) ? liveBatch.class_days : [];
        const dayIsScheduled = scheduledDays.length === 0 || scheduledDays.some((d) => String(d).slice(0, 3).toLowerCase() === dayNames[classStart.getDay()].toLowerCase());
        const isJoinTime = Boolean(liveBatch) && dayIsScheduled && liveClock >= joinOpens;
        const minutesUntil = Math.max(0, Math.ceil((joinOpens.getTime() - liveClock.getTime()) / 60000));
        const roomId = liveBatch ? `LakshyaAcademy-${liveBatch.id.replace(/-/g, "")}-${dateValue.replace(/-/g, "")}` : "";
        const roomUrl = roomId ? `https://meet.jit.si/${roomId}#config.prejoinPageEnabled=true&config.startWithAudioMuted=true&config.startWithVideoMuted=false` : "";
        return <div className="live-class-panel">
          <div className="live-class-heading"><div><span className="live-kicker">ONLINE CLASSROOM</span><h3>Live Class</h3><p>Join your scheduled classroom for a live lesson.</p></div><span className={`live-status ${isJoinTime ? "live-status-ready" : "live-status-wait"}`}>{isJoinTime ? "JOIN AVAILABLE" : "SCHEDULED"}</span></div>
          <div className="live-controls-grid">
            <label>Select batch
              <select value={selectedBatch} onChange={(e) => setSelectedBatch(e.target.value)}>
                <option value="">Choose batch</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name} — {b.subject}</option>)}
              </select>
            </label>
            <label>Class date
              <input type="date" value={classDate} onChange={(e) => setClassDate(e.target.value)} />
            </label>
          </div>
          {liveBatch ? <>
            <div className="live-class-details">
              <div><span>Batch</span><strong>{liveBatch.name}</strong></div>
              <div><span>Subject</span><strong>{liveBatch.subject || "All subjects"}</strong></div>
              <div><span>Class days</span><strong>{scheduledDays.join(", ") || "Not specified"}</strong></div>
              <div><span>Class time</span><strong>{liveBatch.start_time?.slice(0,5)} – {liveBatch.end_time?.slice(0,5)}</strong></div>
            </div>
            {!dayIsScheduled ? <p className="live-info-message">This batch has no class scheduled for the selected day.</p>
              : liveClock < joinOpens ? <p className="live-info-message">Join button will activate 5 minutes before class. Opens in approximately {minutesUntil} minute{minutesUntil === 1 ? "" : "s"}.</p>
              : <p className="live-ready-message">Your live classroom is open. There is no automatic 1 hour 35 minute cutoff in this LMS screen. The scheduled end time is only a timetable reference. Camera, microphone and screen sharing controls are available inside the meeting.</p>}
            <button className="primary live-join-button" disabled={!isJoinTime} onClick={() => window.open(roomUrl, "_blank", "noopener,noreferrer")}>
              {profile.role === "admin" ? "Start Live Class" : "Join Live Class"}
            </button>
            <p className="live-small-note">The meeting opens in a new tab. There is no automatic class-duration timer here. When teaching is finished, the admin should end/close the meeting. Note: with the free public Jitsi room used here, closing the admin tab does not forcibly disconnect every student's tab; strict academy-wide End Class control needs authenticated meeting infrastructure.</p>
          </> : <p className="empty-attendance">No batch available. {profile.role === "admin" ? "Create a batch first." : "Ask the academy admin to enroll you in a batch."}</p>}
        </div>;
      })()}
      {["Notes", "Tests", "Fees"].includes(tab) && <p>{tab} module is planned for the next development phase.</p>}
      {msg && <p className="notice" role="status">{msg}</p>}
    </section></main>
    <footer>Lakshya Competitive Academy · LMS</footer>
  </>;
}
