import Link from 'next/link';
import { CheckCircle2, Search, ShieldAlert, XCircle } from 'lucide-react';
import { verifyPublicCertificate } from '@/lib/actions/certificate-verify';

export default async function PublicCertificateVerifyPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{ code?: string }>;
}) {
  const { tenant } = await params;
  const { code } = await searchParams;
  const trimmedCode = (code || '').trim();

  const lookup = trimmedCode ? await verifyPublicCertificate(tenant, trimmedCode) : null;

  return (
    <div className="min-h-screen bg-[hsl(var(--bg-primary))] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 sm:p-8 space-y-6 shadow-xl">
        <div className="space-y-1 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[hsl(var(--accent))]">
            Official Verification
          </p>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Verify Graduation Certificate
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Enter the exact certificate number or verification code printed on the certificate.
          </p>
        </div>

        <form method="GET" className="space-y-3">
          <label className="block text-xs font-medium text-[hsl(var(--text-secondary))]">
            Certificate Number or Verification Code
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              name="code"
              defaultValue={trimmedCode}
              minLength={8}
              maxLength={128}
              required
              placeholder="e.g. CERT-2026-AB12CD34"
              className="flex-1 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] px-3.5 py-2.5 text-sm font-mono text-[hsl(var(--text-primary))]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[hsl(var(--accent))] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
            >
              <Search className="w-4 h-4" />
              Verify
            </button>
          </div>
        </form>

        {lookup && !lookup.success && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300 flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
            <p>{lookup.error || 'Unable to verify certificate.'}</p>
          </div>
        )}

        {lookup && lookup.success && !lookup.found && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-center space-y-1.5">
            <XCircle className="w-8 h-8 mx-auto text-rose-400" />
            <p className="text-sm font-semibold text-rose-300">No Matching Certificate Found</p>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Check the exact code and ensure you are verifying on the issuing school&apos;s page.
            </p>
          </div>
        )}

        {lookup && lookup.success && lookup.found && lookup.result && (
          <div
            className={`rounded-xl border p-5 space-y-4 ${
              lookup.result.status === 'revoked'
                ? 'border-rose-500/40 bg-rose-500/10'
                : 'border-emerald-500/40 bg-emerald-500/10'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {lookup.result.status === 'revoked' ? (
                <XCircle className="w-6 h-6 text-rose-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
              )}
              <div>
                <p
                  className={`text-sm font-bold uppercase tracking-wide ${
                    lookup.result.status === 'revoked' ? 'text-rose-300' : 'text-emerald-300'
                  }`}
                >
                  {lookup.result.status === 'revoked'
                    ? 'Certificate Revoked'
                    : lookup.result.status === 'reissued'
                      ? 'Valid Certificate (Reissued)'
                      : 'Valid Certificate'}
                </p>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Issued by {lookup.result.school_name}
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border-t border-[hsl(var(--border))] pt-3">
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  Graduate Name
                </dt>
                <dd className="font-semibold text-[hsl(var(--text-primary))]">
                  {lookup.result.student_name}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  Certificate Number
                </dt>
                <dd className="font-mono font-semibold text-[hsl(var(--text-primary))]">
                  {lookup.result.certificate_number}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  Programme
                </dt>
                <dd className="font-medium text-[hsl(var(--text-primary))]">
                  {lookup.result.programme_name}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  Graduation Date
                </dt>
                <dd className="font-medium text-[hsl(var(--text-primary))]">
                  {lookup.result.graduation_date}
                </dd>
              </div>
            </dl>

            {lookup.result.status === 'revoked' && lookup.result.revocation_reason && (
              <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200">
                <span className="font-semibold">Reason: </span>
                {lookup.result.revocation_reason}
              </div>
            )}
          </div>
        )}

        <div className="text-center pt-2 border-t border-[hsl(var(--border))]">
          <Link
            href={`/${tenant}`}
            className="text-xs text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
          >
            Return to school portal
          </Link>
        </div>
      </div>
    </div>
  );
}
