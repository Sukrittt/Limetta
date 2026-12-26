import { ZodError } from "zod";
import superjson from "superjson";
import { TRPCError, initTRPC } from "@trpc/server";

import { getAuthSession } from "@/lib/auth";

// `userId` is set by the server only: by the middleware below, or by tests.
export const createTRPCContext = (): { userId?: string } => {
  return {};
};

const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      // Database errors carry the query and its values; keep them in the logs.
      message:
        error.code === "INTERNAL_SERVER_ERROR"
          ? "Something went wrong"
          : shape.message,
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure;

const enforcedUserIsAuthed = t.middleware(async ({ ctx, next }) => {
  const userId = ctx.userId ?? (await getAuthSession())?.user.id;

  if (!userId) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "User is not authenticated",
    });
  }

  return next({
    ctx: {
      userId,
    },
  });
});

export const privateProcedure = t.procedure.use(enforcedUserIsAuthed);
