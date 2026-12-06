"use client"

import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { KeyRound } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  clearGoogleCredentials,
  clearPlatformCredentials,
  clearVivixCredentials,
  getKeyStatus,
  saveGoogleCredentials,
  savePlatformCredentials,
  saveVivixCredentials,
} from "@/generation/actions"

type Provider = "higgsfield" | "vivix" | "google"
export type KeyStatus = Record<Provider, boolean>

const PROVIDERS: Record<
  Provider,
  {
    title: string
    site: string
    href: string
    note?: string
    save: (data: unknown) => Promise<void>
    clear: () => Promise<void>
  }
> = {
  higgsfield: {
    title: "Higgsfield API key",
    site: "open.higgsfield.ai",
    href: "https://open.higgsfield.ai/api-keys",
    save: savePlatformCredentials,
    clear: clearPlatformCredentials,
  },
  vivix: {
    title: "Vivix API key",
    site: "platform.vivix.ai",
    href: "https://platform.vivix.ai/",
    save: saveVivixCredentials,
    clear: clearVivixCredentials,
  },
  google: {
    title: "Google AI Studio API key",
    site: "aistudio.google.com",
    href: "https://aistudio.google.com/api-keys",
    note: "Gemini Omni video and Nano Banana Pro need billing set up on the key's project; the free tier does not include them.",
    save: saveGoogleCredentials,
    clear: clearGoogleCredentials,
  },
}

/**
 * API key dialog with one section per provider. Server actions store each key
 * in its own httpOnly cookie; the studio only learns whether a key is set.
 */
export function KeyDialog({
  open,
  onOpenChange,
  status,
  onStatusChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  status: KeyStatus
  onStatusChange: (status: KeyStatus) => void
}) {
  useEffect(() => {
    if (open) void getKeyStatus().then(onStatusChange)
  }, [open, onStatusChange])

  const update = (provider: Provider, value: boolean) =>
    onStatusChange({ ...status, [provider]: value })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>
            <KeyRound className="mr-2 size-5 shrink-0 text-q-icon-secondary" />{" "}
            API keys
          </DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-5">
            <p className="text-q-body-sm-regular text-q-text-secondary">
              Keys are kept in HTTP-only cookies in this browser on this
              computer and sent only to their own provider. Vivix models use
              the Vivix key, Google models use the Google key, and all other
              models use the Higgsfield key.
            </p>
            {(Object.keys(PROVIDERS) as Provider[]).map((provider) => (
              <KeySection
                key={provider}
                provider={provider}
                configured={status[provider]}
                onChange={(value) => update(provider, value)}
              />
            ))}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

function KeySection({
  provider,
  configured,
  onChange,
}: {
  provider: Provider
  configured: boolean
  onChange: (configured: boolean) => void
}) {
  const info = PROVIDERS[provider]
  const [apiKey, setApiKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await info.save({ api_key: apiKey })
      setApiKey("")
      onChange(true)
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not save the key"
      )
    } finally {
      setBusy(false)
    }
  }

  const clear = async () => {
    setBusy(true)
    try {
      await info.clear()
      onChange(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-2 rounded-lg border border-q-border-default p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-q-body-sm-medium">{info.title}</span>
        <span
          className={
            configured
              ? "text-q-caption-sm-medium text-primary"
              : "text-q-caption-sm-regular text-q-text-secondary"
          }
        >
          {configured ? "Saved" : "Not set"}
        </span>
      </div>
      <p className="text-q-caption-sm-regular text-q-text-secondary">
        Copy it from{" "}
        <a
          href={info.href}
          target="_blank"
          rel="noreferrer"
          className="text-q-text-link underline"
        >
          {info.site}
        </a>{" "}
        and paste it as-is.{info.note ? ` ${info.note}` : ""}
      </p>
      <Input
        type="password"
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
        placeholder={configured ? "Paste a new key to replace it" : "Paste your API key"}
        aria-label={info.title}
        autoComplete="off"
        spellCheck={false}
        invalid={error != null}
      />
      {error ? (
        <p className="text-q-caption-sm-regular text-q-state-error-fg">
          {error}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-3">
        {configured ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void clear()}
            className="text-q-caption-sm-medium text-q-text-secondary hover:text-q-text-primary disabled:opacity-50"
          >
            Remove
          </button>
        ) : null}
        <Button type="submit" size="sm" disabled={busy || !apiKey.trim()}>
          {configured ? "Replace" : "Save"}
        </Button>
      </div>
    </form>
  )
}
