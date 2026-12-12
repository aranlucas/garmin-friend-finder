"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function RegisterPage() {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState("");
  const [unconfirmedCode, setUnconfirmedCode] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    code: "",
    shortName: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/account/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        router.push("/");
      } else if (response.status === 404 && formData.code === unconfirmedCode) {
        setErrorMessage(
          "This code is invalid or already used. Your earlier attempt may have succeeded. Check your device before requesting a new code.",
        );
      } else {
        setErrorMessage("Registration failed. Check your code and try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    void handleSubmit(event).catch(() => {
      setUnconfirmedCode(formData.code);
      setErrorMessage("We couldn’t confirm registration. Check your connection and try again.");
    });
  };

  return (
    <div className="mx-auto max-w-lg px-5 py-10 sm:px-8 sm:py-16">
      <form onSubmit={onSubmit} className="flex flex-col gap-6">
        <header className="flex flex-col gap-2 border-be pbe-6">
          <h1 className="text-4xl font-bold tracking-tight">Register Device</h1>
          <p className="text-muted-foreground">
            Enter the six-digit registration code and the short name friends will see on the map.
          </p>
        </header>

        <div>
          <label htmlFor="code" className="mbe-2 block text-sm font-medium">
            Code
          </label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            spellCheck={false}
            className="h-11 tabular-nums"
            type="text"
            value={formData.code}
            onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value }))}
            required
          />
        </div>

        <div>
          <label htmlFor="shortName" className="mbe-2 block text-sm font-medium">
            Short Name
          </label>
          <Input
            id="shortName"
            name="shortName"
            autoComplete="off"
            className="h-11"
            type="text"
            value={formData.shortName}
            onChange={(e) => setFormData((prev) => ({ ...prev, shortName: e.target.value }))}
            required
          />
        </div>

        {errorMessage && (
          <p role="alert" className="border-s-2 border-destructive ps-3 text-sm">
            {errorMessage}
          </p>
        )}
        <Button type="submit" className="h-11 w-full" disabled={isSubmitting}>
          {isSubmitting ? "Registering…" : "Register"}
        </Button>
      </form>
    </div>
  );
}
