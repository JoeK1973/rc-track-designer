"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from "firebase/auth";
import { auth } from "@/lib/firebase";

type AuthFormProps = {
  mode: "login" | "register";
};

export default function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const isLogin = mode === "login";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setLoading(true);

    try {
if (isLogin) {
  await signInWithEmailAndPassword(
    auth,
    email,
    password
  );
} else {
  const userCredential =
    await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

  await sendEmailVerification(
    userCredential.user
  );
}

router.push("/account");
    } catch (error) {
      if (error instanceof Error) {
        setErrorMessage(error.message.replace("Firebase: ", ""));
      } else {
        setErrorMessage("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setErrorMessage("");
    setLoading(true);

    try {
      const provider = new GoogleAuthProvider();

      await signInWithPopup(auth, provider);

      router.push("/account");
    } catch (error) {
      if (error instanceof Error) {
        setErrorMessage(error.message.replace("Firebase: ", ""));
      } else {
        setErrorMessage("Unable to sign in with Google. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordReset() {
  setErrorMessage("");
  setResetMessage("");

  if (!email.trim()) {
    setErrorMessage(
      "Enter your email address first, then click Forgot password."
    );
    return;
  }

  setLoading(true);

  try {
    await sendPasswordResetEmail(auth, email.trim());

    setResetMessage(
      "Password reset email sent. Please check your inbox."
    );
  } catch (error) {
    if (error instanceof Error) {
      setErrorMessage(error.message.replace("Firebase: ", ""));
    } else {
      setErrorMessage(
        "Unable to send the password reset email. Please try again."
      );
    }
  } finally {
    setLoading(false);
  }
}
  
  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <label>
        Email address
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          required
        />
      </label>

      <label>
        Password
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={isLogin ? "Your password" : "At least 6 characters"}
          minLength={6}
          required
        />
      </label>

      {isLogin && (
  <button
    type="button"
    className="forgot-password-button"
    onClick={handlePasswordReset}
    disabled={loading}
  >
    Forgot password?
  </button>
)}

      {errorMessage && (
        <div className="auth-error" role="alert">
          {errorMessage}
        </div>
      )}

      {resetMessage && (
  <div className="auth-success" role="status">
    {resetMessage}
  </div>
)}

      <button className="primary-button auth-submit" disabled={loading}>
        {loading
          ? "Please wait..."
          : isLogin
            ? "Login"
            : "Create account"}
      </button>

            <button
        type="button"
        className="secondary-button auth-submit"
        onClick={handleGoogleSignIn}
        disabled={loading}
      >
        Continue with Google
      </button>

      <p className="auth-switch">
        {isLogin ? "Don't have an account?" : "Already have an account?"}{" "}
        <Link href={isLogin ? "/register" : "/login"}>
          {isLogin ? "Register" : "Login"}
        </Link>
      </p>
    </form>
  );
}
