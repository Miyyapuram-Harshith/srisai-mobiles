import {successResponse,errorResponse} from '../_shared/responses';
interface Env { TURNSTILE_SECRET?:string; TURNSTILE_SITE_KEY?:string }

export const onRequestGet: PagesFunction<Env> = ({env}) => {
  if (!!env.TURNSTILE_SECRET !== !!env.TURNSTILE_SITE_KEY) {
    return errorResponse('Checkout verification is unavailable.', 'CONFIG', 503);
  }
  return successResponse({siteKey:env.TURNSTILE_SITE_KEY || null});
};
