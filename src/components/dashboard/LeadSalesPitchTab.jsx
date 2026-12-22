"use client";

import React, { useState, useEffect } from "react";
import {
  Sparkles,
  Copy,
  Check,
  RefreshCw,
  MessageCircle,
  PhoneCall,
  User,
  GraduationCap,
  Landmark,
  HelpCircle,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";

const PROFILES = [
  "Working Professional",
  "Student / Fresher",
  "Job Seeker",
  "Self-Employed / Business Owner",
  "Homemaker / Career Break",
];

const GOALS = [
  "Promotion / Salary Hike",
  "Career Switch",
  "Degree Completion",
  "Higher Studies",
  "Business Growth",
  "Govt / Competitive Exam",
];

const BUDGETS = [
  "Needs No-Cost EMI",
  "Can Pay Semester-Wise",
  "Can Pay Full Fee",
  "Not Sure Yet",
];

const TIMELINES = [
  "Immediate (This Intake)",
  "Next 1–2 Months",
  "Just Exploring",
];

const CONCERNS = [
  "Budget / Fees",
  "Time Management",
  "Degree Recognition",
  "Placement Support",
  "Comparing Universities",
];

function PillGroup({ label, options, value, onChange }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-700">{label}</span>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-[10px] font-medium text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = value === opt;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onChange(active ? "" : opt)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                active
                  ? "bg-[#8B1E1E] text-white border-[#8B1E1E]"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function LeadSalesPitchTab({ lead }) {
  const { addToast } = useToast();
  const [leadName, setLeadName] = useState(lead?.name || "");
  const [course, setCourse] = useState(lead?.course || "");
  const [university, setUniversity] = useState(lead?.college || "");
  const [tone, setTone] = useState("consultative");
  const [language, setLanguage] = useState("English");

  // Lead profiling & probing state
  const [profile, setProfile] = useState("");
  const [goal, setGoal] = useState("");
  const [budget, setBudget] = useState("");
  const [timeline, setTimeline] = useState("");
  const [concern, setConcern] = useState("");

  // Qualification & eligibility state
  const [twelfthBoard, setTwelfthBoard] = useState("");
  const [twelfthMarks, setTwelfthMarks] = useState("");
  const [gradUniversity, setGradUniversity] = useState("");
  const [gradMarks, setGradMarks] = useState("");
  const [eligibilityNote, setEligibilityNote] = useState("");

  const isMasters = /\b(mba|mca|m\.?\s?com|m\.?\s?sc|m\.?\s?a|m\.?\s?tech|pgdm|pg|post\s?grad|master)/i.test(
    String(course || "")
  );

  const [colleges, setColleges] = useState([]);
  const [courses, setCourses] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [callPitch, setCallPitch] = useState("");
  const [whatsappPitch, setWhatsappPitch] = useState("");
  const [probingQuestions, setProbingQuestions] = useState([]);
  const [provider, setProvider] = useState("");
  const [pitchStarted, setPitchStarted] = useState(false);
  const [copiedCall, setCopiedCall] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);

  useEffect(() => {
    fetch("/api/crm/options")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          if (Array.isArray(d.colleges)) setColleges(d.colleges);
          if (Array.isArray(d.courses)) setCourses(d.courses);
        }
      })
      .catch(() => {});
  }, []);

  const latestNote = (() => {
    const notes = lead?.notes;
    if (!Array.isArray(notes) || notes.length === 0) return "";
    const first = notes[0];
    return typeof first === "string" ? first : first?.text || "";
  })();

  const fetchPitch = async (overrides = {}, { silent = false } = {}) => {
    const reqCourse = (overrides.course ?? course).trim();
    const reqUniv = (overrides.university ?? university).trim();
    if (!reqCourse && !reqUniv) {
      if (!silent) {
        addToast({ title: "Required", description: "Please select or enter a course or university.", type: "error" });
      }
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch("/api/leads/sales-pitch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadName: (overrides.leadName ?? leadName).trim(),
          course: reqCourse,
          university: reqUniv,
          tone: overrides.tone ?? tone,
          language: overrides.language ?? language,
          notes: latestNote,
          profile: overrides.profile ?? profile,
          goal: overrides.goal ?? goal,
          budget: overrides.budget ?? budget,
          timeline: overrides.timeline ?? timeline,
          concern: overrides.concern ?? concern,
          programLevel: isMasters ? "masters" : "graduation",
          twelfthBoard: (overrides.twelfthBoard ?? twelfthBoard).trim(),
          twelfthMarks: (overrides.twelfthMarks ?? twelfthMarks).trim(),
          gradUniversity: (overrides.gradUniversity ?? gradUniversity).trim(),
          gradMarks: (overrides.gradMarks ?? gradMarks).trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to generate sales pitch");
      }
      setCallPitch(data.callPitch || "");
      setWhatsappPitch(data.whatsappPitch || "");
      setProbingQuestions(Array.isArray(data.probingQuestions) ? data.probingQuestions : []);
      setEligibilityNote(data.eligibilityNote || "");
      setProvider(data.provider || "");
      setPitchStarted(true);
      if (!silent) {
        addToast({
          title: "Sales Pitch Ready",
          description: `Generated live call pitch for ${leadName || "this lead"}.`,
          type: "success",
        });
      }
    } catch (err) {
      if (!silent) {
        addToast({ title: "Error", description: err.message, type: "error" });
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerate = async (e) => {
    if (e) e.preventDefault();
    await fetchPitch({}, { silent: false });
  };

  // Helper to update a profiling pill and immediately refine the live pitch
  const updateProfileField = (setter, key, nextVal) => {
    setter(nextVal);
    if (pitchStarted) {
      fetchPitch({ [key]: nextVal }, { silent: true });
    }
  };

  const copyText = async (text, which) => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "call") {
        setCopiedCall(true);
        setTimeout(() => setCopiedCall(false), 1800);
      } else {
        setCopiedWa(true);
        setTimeout(() => setCopiedWa(false), 1800);
      }
      addToast({ title: "Copied", description: "Copied to clipboard.", type: "success" });
    } catch {}
  };

  return (
    <div className="p-4 sm:p-5 space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#8B1E1E] to-amber-600 text-white flex items-center justify-center shadow-sm">
          <Sparkles className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-900">AI Probing &amp; Sales Pitch Generator</h3>
          <p className="text-xs text-slate-500">
            Quickly profile the lead&apos;s background &amp; goals to get targeted probing questions, a tailored call script, and a WhatsApp pitch.
          </p>
        </div>
      </div>

      {/* Inputs + Profiling Form */}
      <form
        onSubmit={handleGenerate}
        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 flex items-center gap-1 mb-1">
              <User className="h-3.5 w-3.5 text-slate-400" /> Lead Name
            </label>
            <input
              type="text"
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
              placeholder="Lead full name"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white font-medium text-slate-900"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 flex items-center gap-1 mb-1">
              <Landmark className="h-3.5 w-3.5 text-slate-400" /> University
            </label>
            <input
              type="text"
              list="pitch-colleges-list"
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
              placeholder="Select or type university"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white font-medium text-slate-900"
            />
            <datalist id="pitch-colleges-list">
              {colleges.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="font-semibold text-slate-700 flex items-center gap-1 mb-1">
              <GraduationCap className="h-3.5 w-3.5 text-slate-400" /> Course
            </label>
            <input
              type="text"
              list="pitch-courses-list"
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder="Select or type course"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white font-medium text-slate-900"
            />
            <datalist id="pitch-courses-list">
              {courses.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Tone</label>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white font-medium"
            >
              <option value="consultative">Consultative</option>
              <option value="friendly">Friendly &amp; Warm</option>
              <option value="urgent">Urgent / Closing</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white font-medium"
            >
              <option value="English">English</option>
              <option value="Hinglish">Hinglish</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={generating}
            className="ml-auto inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#8B1E1E] text-white font-semibold hover:bg-[#6d1414] disabled:opacity-60 cursor-pointer"
          >
            {generating ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Updating Pitch...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" /> {pitchStarted ? "Update / Expand Pitch" : "Start Call Pitch"}
              </>
            )}
          </button>
        </div>

        {/* Live Profiling & Qualification — revealed after call pitch starts */}
        {pitchStarted && (
          <div className="rounded-xl border border-rose-200/80 bg-white p-3.5 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="text-[11px] font-bold text-[#8B1E1E] uppercase tracking-wide flex items-center gap-1.5">
                <HelpCircle className="h-3.5 w-3.5" /> Live Call Profiling — tap answers as the call progresses to expand the pitch
              </div>
              {generating && (
                <span className="text-[10px] font-semibold text-amber-700 flex items-center gap-1">
                  <RefreshCw className="h-3 w-3 animate-spin" /> Refining pitch…
                </span>
              )}
            </div>
            {/* Step 1: ALWAYS confirm Qualification & Eligibility first */}
            <div className="pb-3 border-b border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-[11px] font-bold text-[#8B1E1E] flex items-center gap-1.5">
                  <GraduationCap className="h-3.5 w-3.5 text-[#8B1E1E]" />
                  1. Confirm Qualification &amp; Eligibility First ({isMasters ? "Master's / PG" : "Graduation / UG"})
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-[#8B1E1E] border border-rose-200">
                  {isMasters
                    ? "Ask First: 12th Board & Marks + Graduation University & Marks"
                    : "Ask First: 12th Board & Marks"}
                </span>
              </div>
              <div className={`grid grid-cols-1 ${isMasters ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2"} gap-2.5 text-xs`}>
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">12th Board</label>
                  <input
                    type="text"
                    list="pitch-boards-list"
                    value={twelfthBoard}
                    onChange={(e) => setTwelfthBoard(e.target.value)}
                    onBlur={() => fetchPitch({}, { silent: true })}
                    placeholder="e.g. CBSE / ICSE / State"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <datalist id="pitch-boards-list">
                    <option value="CBSE" />
                    <option value="ICSE / ISC" />
                    <option value="NIOS" />
                    <option value="UP Board" />
                    <option value="Maharashtra State Board" />
                    <option value="Bihar Board" />
                    <option value="RBSE" />
                  </datalist>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">12th Marks (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={twelfthMarks}
                    onChange={(e) => setTwelfthMarks(e.target.value)}
                    onBlur={() => fetchPitch({}, { silent: true })}
                    placeholder="e.g. 68"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>
                {isMasters && (
                  <>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-600 block mb-1">Graduation University</label>
                      <input
                        type="text"
                        value={gradUniversity}
                        onChange={(e) => setGradUniversity(e.target.value)}
                        onBlur={() => fetchPitch({}, { silent: true })}
                        placeholder="e.g. DU / IGNOU / Amity"
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-600 block mb-1">Graduation Marks (%)</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={gradMarks}
                        onChange={(e) => setGradMarks(e.target.value)}
                        onBlur={() => fetchPitch({}, { silent: true })}
                        placeholder="e.g. 62"
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  </>
                )}
              </div>
              {eligibilityNote && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-medium text-emerald-900">
                  <strong>Eligibility Check:</strong> {eligibilityNote}
                </div>
              )}
            </div>

            <PillGroup
              label="2. Who is the lead currently?"
              options={PROFILES}
              value={profile}
              onChange={(v) => updateProfileField(setProfile, "profile", v)}
            />
            <PillGroup
              label="3. Primary Goal"
              options={GOALS}
              value={goal}
              onChange={(v) => updateProfileField(setGoal, "goal", v)}
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <PillGroup
                label="4. Budget / Payment Preference"
                options={BUDGETS}
                value={budget}
                onChange={(v) => updateProfileField(setBudget, "budget", v)}
              />
              <PillGroup
                label="5. Joining Timeline"
                options={TIMELINES}
                value={timeline}
                onChange={(v) => updateProfileField(setTimeline, "timeline", v)}
              />
            </div>
            <PillGroup
              label="6. Main Concern / Objection (if any)"
              options={CONCERNS}
              value={concern}
              onChange={(v) => updateProfileField(setConcern, "concern", v)}
            />
          </div>
        )}
      </form>

      {/* Probing Questions Card */}
      {probingQuestions.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 overflow-hidden shadow-2xs">
          <div className="px-4 py-3 border-b border-amber-200/70 flex items-center gap-2 text-xs font-bold text-amber-900 bg-amber-50">
            <HelpCircle className="h-4 w-4 text-amber-600" />
            Probing Questions to Ask on the Call
          </div>
          <ul className="p-4 space-y-2 text-xs sm:text-[13px] text-amber-950">
            {probingQuestions.map((q, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="h-5 w-5 rounded-full bg-amber-200/80 text-amber-900 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{q}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Output Cards */}
      {(callPitch || whatsappPitch) && (
        <div className="space-y-4">
          {callPitch && (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <PhoneCall className="h-3.5 w-3.5 text-[#8B1E1E]" />
                  Tailored Phone Call Sales Pitch
                  {provider && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-[#8B1E1E] border border-rose-200">
                      {provider === "openai" ? "OpenAI" : provider === "gemini" ? "Gemini AI" : "Smart Pitch"}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => copyText(callPitch, "call")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {copiedCall ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCall ? "Copied" : "Copy Pitch"}
                </button>
              </div>
              <pre className="p-4 text-xs sm:text-[13px] text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                {callPitch}
              </pre>
            </div>
          )}

          {whatsappPitch && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 overflow-hidden shadow-2xs">
              <div className="px-4 py-3 border-b border-emerald-100 flex items-center justify-between bg-emerald-50/80">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                  Ready-to-Send WhatsApp Pitch
                </div>
                <button
                  type="button"
                  onClick={() => copyText(whatsappPitch, "wa")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-white text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                >
                  {copiedWa ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedWa ? "Copied" : "Copy WhatsApp"}
                </button>
              </div>
              <pre className="p-4 text-xs sm:text-[13px] text-emerald-950 whitespace-pre-wrap font-sans leading-relaxed">
                {whatsappPitch}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
