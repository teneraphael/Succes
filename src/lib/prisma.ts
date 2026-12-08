import { PrismaClient } from "@prisma/client";
import { postVariantReadFallback } from "./post-variant-fallback";

const prismaClientSingleton = () => {
  const client = new PrismaClient();
  client.$use(postVariantReadFallback);
  return client;
};

declare global {
  var prismaGlobal: undefined | ReturnType<typeof prismaClientSingleton>;
}

const prisma = globalThis.prismaGlobal ?? prismaClientSingleton();

export default prisma;

if (process.env.NODE_ENV !== "production") globalThis.prismaGlobal = prisma;
