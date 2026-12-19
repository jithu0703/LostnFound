import React, { useState } from "react";
import api from "../utils/api";

export default function LoginModal({ onClose, onLoginSuccess }) {
  const [isSignup, setIsSignup] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");
  const [challengeId, setChallengeId] = useState(null);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submitCredentials = async (resend = false) => {
    setError('');
    const address = email.trim().toLowerCase();
    if (!address.endsWith('@psgtech.ac.in')) {
      return setError('Only @psgtech.ac.in emails allowed.');
    }
    if (isSignup && name.trim().length < 3) {
      return setError("Name must be at least 3 characters.");
    }
    if (isSignup && !/^\d{10}$/.test(phone)) {
      return setError("Please enter a valid 10-digit phone number.");
    }
    if (isSignup && password.length < 6) {
      return setError("Password must be at least 6 characters.");
    }
    if (!password) {
      return setError("Please enter your password.");
    }
    const verification = challengeId && !resend;
    if (verification && !/^\d{6}$/.test(code)) {
      return setError('Enter the six-digit verification code.');
    }

    setSubmitting(true);
    try {
      const response = await api.post(isSignup ? '/auth/signup' : '/auth/login', {
        email: address, password, rememberMe,
        ...(isSignup ? { name, phone } : {}),
        ...(verification ? { challengeId, code } : {}),
      });

      if (response.status === 202) {
        setChallengeId(response.data.challengeId);
        setCode('');
        return;
      }

      const { token, user } = response.data;
      localStorage.setItem("token", token);
      localStorage.setItem("currentUser", JSON.stringify(user));
      if (onLoginSuccess) onLoginSuccess(user);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not complete sign-in. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center pointer-events-auto">
      {/* Subtle overlay to preserve the visibility of the landing page */}
      <div className="absolute inset-0 bg-black/10" onClick={onClose}></div>
      
      {/* Glassmorphism Modal Card */}
      <div className="relative bg-white/[0.03] backdrop-blur-[32px] border border-white/10 p-10 rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.5)] w-[400px] text-center transform transition-all ring-1 ring-white/5">
        
        {/* Close button */}
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 text-lost-muted hover:text-white transition-colors cursor-pointer"
        >
          ✕
        </button>

        <h2 className="font-syne font-bold text-2xl text-white mb-6 tracking-wide">
          {challengeId ? 'Verify your campus email' : isSignup ? "Join the Network" : "Enter the Portal"}
        </h2>

        <form onSubmit={(event) => { event.preventDefault(); submitCredentials(); }}>
        {challengeId ? (
          <div className="mb-4 text-white">
            <p className="mb-4 text-sm">Enter the six-digit code sent to {email.trim()}.</p>
            <label htmlFor="campus-code" className="block mb-2 text-sm">Verification code</label>
            <input
              id="campus-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
              className="w-full bg-lost-mid border border-white/10 p-3 rounded-lg text-center tracking-widest"
            />
          </div>
        ) : <>
        {isSignup && (
          <>
            <input
              type="text"
              placeholder="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-lost-mid border border-white/5 text-white p-3 mb-3 rounded-lg outline-none focus:border-found-gold/50 transition-colors font-sans"
            />
            <input
              type="tel"
              placeholder="Phone Number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full bg-lost-mid border border-white/5 text-white p-3 mb-3 rounded-lg outline-none focus:border-found-gold/50 transition-colors font-sans"
            />
          </>
        )}

        <input
          type="email"
          placeholder="Email (@psgtech.ac.in)"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full bg-lost-mid border border-white/5 text-white p-3 mb-3 rounded-lg outline-none focus:border-found-gold/50 transition-colors font-sans"
        />

        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full bg-lost-mid border border-white/5 text-white p-3 mb-2 rounded-lg outline-none focus:border-found-gold/50 transition-colors font-sans"
        />

        <div className="flex items-center gap-2 mb-6 px-1">
          <input
            type="checkbox"
            id="rememberMe"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="w-4 h-4 rounded border-white/10 bg-lost-mid text-found-gold focus:ring-found-gold/30 accent-found-gold cursor-pointer"
          />
          <label htmlFor="rememberMe" className="text-xs font-syne font-bold text-lost-muted uppercase tracking-widest cursor-pointer select-none">
            Keep me logged in
          </label>
        </div>
        </>}

        {error && (
          <div role="alert" className="bg-red-950/40 border border-red-500/30 text-red-300 font-syne font-bold text-sm py-2 px-3 rounded-md mb-4 shadow-[0_0_10px_rgba(239,68,68,0.2)]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 bg-found-gold text-white font-syne font-bold rounded-lg shadow-[0_4px_14px_rgba(200,147,58,0.4)] hover:-translate-y-0.5 hover:shadow-[0_6px_20px_rgba(200,147,58,0.6)] transition-all uppercase tracking-wider text-sm cursor-pointer"
        >
          {submitting ? 'Please wait…' : challengeId ? 'Verify code' : isSignup ? "Sign Up" : "Login"}
        </button>
        </form>

        {challengeId ? (
          <div className="mt-5 flex justify-center gap-5 text-sm text-white">
            <button type="button" className="underline" onClick={() => submitCredentials(true)} disabled={submitting}>Resend code</button>
            <button type="button" className="underline" disabled={submitting} onClick={() => {
              setChallengeId(null);
              setCode('');
              setError('');
            }}>Back</button>
          </div>
        ) : <button
          type="button"
          disabled={submitting}
          className="mt-6 text-white font-sans font-semibold tracking-wide text-sm cursor-pointer hover:text-found-candle transition-colors underline underline-offset-4 opacity-90 hover:opacity-100"
          onClick={() => {
            setIsSignup(!isSignup);
            setError("");
          }}
        >
          {isSignup
            ? "Already have an account? Login"
            : "Lost in the dark? Sign up"}
        </button>}
      </div>
    </div>
  );
}
