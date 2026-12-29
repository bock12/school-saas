export type PublicRegistrationPlanDecision =
  | { allowed: true; plan: 'starter'; tenantStatus: 'trial' }
  | { allowed: false; httpStatus: 400 | 402; error: string };

/**
 * Public self-service registration has no verified payment-provider callback.
 * It may therefore grant only the no-payment Starter trial.
 */
export function resolvePublicRegistrationPlan(value: unknown): PublicRegistrationPlanDecision {
  // Preserve the existing documented default for older clients that omit plan.
  if (value === undefined || value === 'starter') {
    return { allowed: true, plan: 'starter', tenantStatus: 'trial' };
  }

  if (value === 'pro' || value === 'enterprise') {
    return {
      allowed: false,
      httpStatus: 402,
      error: 'Paid plans require verified payment or administrative approval. Select the Starter trial to continue self-service registration.',
    };
  }

  return {
    allowed: false,
    httpStatus: 400,
    error: 'The selected subscription plan is not available for public self-service registration.',
  };
}
