import { ExampleCase } from "../components/ExampleCards";
import examplesData from "../data/examples.json";

export async function loadExamples(): Promise<ExampleCase[]> {
  return (examplesData.examples as ExampleCase[]) || [];
}
