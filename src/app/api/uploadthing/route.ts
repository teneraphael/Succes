import { createRouteHandler } from "uploadthing/next";
import { fileRouter } from "./core";

export const maxDuration = 60;

export const { GET, POST } = createRouteHandler({
  router: fileRouter,
});
