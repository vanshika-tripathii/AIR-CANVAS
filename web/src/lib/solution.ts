import { z } from "zod";

export const SolutionSchema = z.object({
  is_maths: z.boolean().describe("False if the image has no readable maths"),
  problem: z.string().describe("The maths as you read it, or an empty string"),
  steps: z.array(z.string()).describe("Short solving steps, in order"),
  answer: z.string().describe("The final answer only, or an empty string"),
});

export type Solution = z.infer<typeof SolutionSchema>;
