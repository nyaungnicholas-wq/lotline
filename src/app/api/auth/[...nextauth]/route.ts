import { handlers } from "@/auth";

// NextAuth v5 exposes both HTTP verbs from a single handlers object.
export const { GET, POST } = handlers;
