import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { pushSubscriptionSchema } from '@/lib/validations/notifications';

type PushSubscriptionRpcClient = {
  rpc(
    fn: 'upsert_push_subscription',
    args: {
      p_portal_token: string;
      p_endpoint: string;
      p_p256dh: string;
      p_auth: string;
      p_user_agent?: string | null;
    }
  ): Promise<{ error: { message?: string } | null }>;
  rpc(
    fn: 'delete_push_subscription',
    args: {
      p_portal_token: string;
      p_endpoint: string;
    }
  ): Promise<{ error: { message?: string } | null }>;
};

const deletePushSubscriptionSchema = pushSubscriptionSchema.pick({
  token: true,
  endpoint: true,
});

function isInvalidPortalTokenError(message: string | undefined): boolean {
  if (!message) return false;
  return /invalid portal token|portal token not found/i.test(message);
}

async function parseJsonBody(
  request: NextRequest
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  try {
    const data = await request.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid JSON request body' },
        { status: 400 }
      ),
    };
  }
}

function handleRpcError(
  error: { message?: string },
  fallbackMessage: string
): NextResponse {
  if (isInvalidPortalTokenError(error.message)) {
    return NextResponse.json(
      { error: 'Invalid portal token' },
      { status: 404 }
    );
  }

  console.error('Unexpected push subscription RPC error:', error.message || error);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}

export async function POST(request: NextRequest) {
  const bodyResult = await parseJsonBody(request);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = pushSubscriptionSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message || 'Invalid push subscription payload',
      },
      { status: 400 }
    );
  }

  const supabase = (await createClient()) as unknown as PushSubscriptionRpcClient;
  const { error } = await supabase.rpc('upsert_push_subscription', {
    p_portal_token: parsed.data.token,
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.keys.p256dh,
    p_auth: parsed.data.keys.auth,
    p_user_agent: request.headers.get('user-agent')?.slice(0, 512) || null,
  });

  if (error) {
    return handleRpcError(error, 'Failed to save push subscription');
  }

  return NextResponse.json({ success: true }, { status: 200 });
}

export async function DELETE(request: NextRequest) {
  const bodyResult = await parseJsonBody(request);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = deletePushSubscriptionSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message || 'Invalid unsubscribe payload',
      },
      { status: 400 }
    );
  }

  const supabase = (await createClient()) as unknown as PushSubscriptionRpcClient;
  const { error } = await supabase.rpc('delete_push_subscription', {
    p_portal_token: parsed.data.token,
    p_endpoint: parsed.data.endpoint,
  });

  if (error) {
    return handleRpcError(error, 'Failed to delete push subscription');
  }

  return NextResponse.json({ success: true }, { status: 200 });
}
