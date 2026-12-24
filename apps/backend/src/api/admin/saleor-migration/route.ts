import { handle, pageState } from "./helpers"

export const GET = handle((req) => pageState(req.scope))
