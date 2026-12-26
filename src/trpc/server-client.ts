import { cache } from "react";

import { appRouter } from "@/server";

// Calls the API directly, without an HTTP round trip. The session is read from
// the request's cookies.
export const serverClient = appRouter.createCaller({});

// The layout and the page both need the user; read it once per request.
export const getCurrentUser = cache(() => serverClient.user.getCurrentUser());
