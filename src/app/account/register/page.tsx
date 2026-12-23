"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function registrationError(status: number, retriedAfterLostResponse: boolean): string {
  if (status === 401) {
    return "Sign in with shared Auth as a group member to register a device.";
  }

  if (status === 409) {
    return retriedAfterLostResponse
      ? "This device is already registered. Your earlier attempt may have succeeded. Check the dashboard before choosing another ID."
      : "This device ID is already registered.";
  }

  return "Registration failed. Check the device ID and try again.";
}

export default function RegisterPage() {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState("");
  const [unconfirmedId, setUnconfirmedId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    id: "",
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
      } else {
        setErrorMessage(registrationError(response.status, formData.id === unconfirmedId));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    void handleSubmit(event).catch(() => {
      setUnconfirmedId(formData.id);
      setErrorMessage("We couldn’t confirm registration. Check your connection and try again.");
    });
  };

  return (
    <div className="mx-auto max-w-lg px-5 py-10 sm:px-8 sm:py-16">
      <form onSubmit={onSubmit} className="flex flex-col gap-6">
        <header className="flex flex-col gap-2 border-be pbe-6">
          <h1 className="text-4xl font-bold tracking-tight">Register Device</h1>
          <p className="text-muted-foreground">
            Enter the device’s ID and the short name your group will see on the map. The device is
            linked to your shared Auth account, and only you can update its location.
          </p>
        </header>

        <div>
          <label htmlFor="deviceId" className="mbe-2 block text-sm font-medium">
            Device ID
          </label>
          <Input
            id="deviceId"
            name="id"
            autoComplete="off"
            spellCheck={false}
            className="h-11"
            type="text"
            value={formData.id}
            onChange={(e) => {
              setErrorMessage("");
              setFormData({ ...formData, id: e.target.value });
            }}
            readOnly={isSubmitting}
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
            onChange={(e) => setFormData({ ...formData, shortName: e.target.value })}
            readOnly={isSubmitting}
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
