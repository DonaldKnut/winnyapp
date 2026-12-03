import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException
} from "@nestjs/common";

export type NutritionFoodItem = {
  name: string;
  portionGrams: number;
  caloriesKcal: number | null;
  proteinG: number | null;
  carbohydratesG: number | null;
  fatG: number | null;
  fiberG: number | null;
  sugarG: number | null;
  sodiumMg: number | null;
  source: "usda" | "photo-estimate";
};

export type NutritionFacts = {
  isFood: boolean;
  name: string;
  brand: string | null;
  servingSize: string;
  foodItems: NutritionFoodItem[];
  caloriesKcal: number | null;
  energyKj: number | null;
  proteinG: number | null;
  carbohydratesG: number | null;
  fatG: number | null;
  fiberG: number | null;
  sugarG: number | null;
  sodiumMg: number | null;
  source: "photo-estimate" | "usda" | "barcode-label";
  confidence: "estimated" | "database" | "label";
  notes: string;
};

type VisionFood = {
  name: string;
  portionGrams: number;
  caloriesKcal: number;
  proteinG: number | null;
  carbohydratesG: number | null;
  fatG: number | null;
  fiberG: number | null;
  sugarG: number | null;
  sodiumMg: number | null;
};

type OpenFoodFactsProduct = {
  product_name?: unknown;
  product_name_en?: unknown;
  brands?: unknown;
  quantity?: unknown;
  serving_size?: unknown;
  nutriments?: Record<string, unknown>;
};

type OpenFoodFactsResponse = { status?: unknown; product?: OpenFoodFactsProduct };

type FdcNutrient = {
  nutrientId?: unknown;
  nutrientName?: unknown;
  unitName?: unknown;
  value?: unknown;
};

type FdcFood = {
  fdcId?: unknown;
  description?: unknown;
  foodNutrients?: FdcNutrient[];
};

type FdcSearchResponse = { foods?: FdcFood[] };

const nutritionKeys = [
  "caloriesKcal",
  "proteinG",
  "carbohydratesG",
  "fatG",
  "fiberG",
  "sugarG",
  "sodiumMg"
] as const;

function optionalNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return value;
}

function rounded(value: number | null, digits = 1): number | null {
  if (value === null) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function productText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function nutrient(nutrients: Record<string, unknown>, key: string): number | null {
  return optionalNumber(nutrients[key]);
}

@Injectable()
export class NutritionService {
  async analyzePhoto(file: Express.Multer.File): Promise<NutritionFacts> {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        "Photo nutrition estimates are not configured. OPENAI_API_KEY is missing from the API environment. Set it in backend/.env for local development or in your API deployment secrets, then restart the API. backend/.env.example is only a template and is not loaded."
      );
    }

    const model = process.env.OPENAI_VISION_MODEL?.trim() || "gpt-4o-mini";
    let response: Response;
    try {
      response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 900,
          response_format: { type: "json_object" },
          messages: [{
            role: "user",
            content: [
              {
                type: "text",
                text: [
                  "First determine whether the image clearly contains food or a drink intended for people to consume. A prepared meal, ingredient, snack, or identifiable food product counts as food. Objects, animals, scenery, people without visible food, and unrelated images do not.",
                  "Return exactly one JSON object with these fields: isFood (boolean), name (short meal name), servingSize (short total serving description), foods (array of visible food components), notes (one short explanation).",
                  "Each foods item must contain name (specific plain food name suitable for a nutrition database search), portionGrams (estimated edible weight of that item in the pictured serving), caloriesKcal, proteinG, carbohydratesG, fatG, fiberG, sugarG and sodiumMg (nutrition estimates for that item's portion; use null when uncertain). Include at most 8 distinct visible foods. Do not invent hidden ingredients.",
                  "If isFood is false, foods must be an empty array, name should describe what is visible and notes must ask the user to photograph a clearly visible food or drink.",
                  "Estimate portions from visual evidence, explain uncertainty in notes, and use realistic nonnegative values. The food identification and portions are estimates; do not claim exact measurement.",
                  "This is an approximate wellness estimate, not a medical or laboratory measurement."
                ].join(" ")
              },
              {
                type: "image_url",
                image_url: {
                  url: `data:${file.mimetype};base64,${file.buffer.toString("base64")}`,
                  detail: "high"
                }
              }
            ]
          }]
        })
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new BadGatewayException("Photo analysis timed out. Please try again.");
      }
      throw new BadGatewayException("Could not connect to the photo nutrition service.");
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new ServiceUnavailableException("The photo nutrition service is not configured correctly.");
      }
      if (response.status === 429) {
        const errorCode = await this.getOpenAiErrorCode(response);
        if (errorCode === "insufficient_quota" || errorCode === "billing_hard_limit_reached") {
          throw new ServiceUnavailableException(
            "OpenAI has no available project quota for photo analysis. Check billing, credits, and the project's usage limits, then try again."
          );
        }

        const retryAfter = this.getRetryAfter(response);
        const retryMessage = retryAfter
          ? ` Try again in about ${retryAfter} seconds.`
          : " Wait briefly, then try again.";
        if (errorCode === "rate_limit_exceeded" || errorCode === "rate_limit_error") {
          throw new BadGatewayException(`OpenAI's photo-analysis rate limit was reached.${retryMessage}`);
        }
        throw new BadGatewayException(
          `OpenAI returned HTTP 429. This can mean exhausted project quota or a temporary rate limit. Check billing and usage limits.${retryMessage}`
        );
      }
      throw new BadGatewayException("The photo nutrition service could not analyze this image.");
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new BadGatewayException("The photo nutrition service returned an invalid response.");
    }
    const content = this.getAssistantContent(payload);
    let estimate: unknown;
    try {
      estimate = JSON.parse(content) as unknown;
    } catch {
      throw new BadGatewayException("The photo nutrition service returned an invalid estimate.");
    }
    if (!estimate || typeof estimate !== "object" || Array.isArray(estimate)) {
      throw new BadGatewayException("The photo nutrition service returned an invalid estimate.");
    }

    const result = estimate as Record<string, unknown>;
    if (typeof result.isFood !== "boolean") {
      throw new BadGatewayException("The photo nutrition service returned an invalid food identification.");
    }

    if (!result.isFood) {
      return {
        isFood: false,
        name: productText(result.name) ?? "No food detected",
        brand: null,
        servingSize: "",
        foodItems: [],
        caloriesKcal: null,
        energyKj: null,
        proteinG: null,
        carbohydratesG: null,
        fatG: null,
        fiberG: null,
        sugarG: null,
        sodiumMg: null,
        source: "photo-estimate",
        confidence: "estimated",
        notes: productText(result.notes) ?? "This image does not appear to contain identifiable food. Please photograph a food or drink."
      };
    }

    if (!Array.isArray(result.foods) || result.foods.length === 0 || result.foods.length > 8) {
      throw new BadGatewayException("The photo nutrition service returned an invalid food list.");
    }

    const visionFoods = result.foods.map((food) => this.parseVisionFood(food));
    const foodItems = await Promise.all(visionFoods.map(async (food) => {
      const databaseValues = await this.lookupUsdaFood(food.name, food.portionGrams);
      return {
        ...food,
        ...(databaseValues ?? {}),
        source: databaseValues ? "usda" as const : "photo-estimate" as const
      };
    }));
    const totals = this.totalNutrition(foodItems);
    if (totals.caloriesKcal === null) {
      throw new BadGatewayException(
        productText(result.notes) ?? "Could not estimate the calories for this food. Try another photo."
      );
    }
    const allFromUsda = foodItems.every((item) => item.source === "usda");
    const anyFromUsda = foodItems.some((item) => item.source === "usda");

    return {
      isFood: true,
      name: productText(result.name) ?? "Food estimate",
      brand: null,
      servingSize: productText(result.servingSize) ??
        `${foodItems.reduce((sum, item) => sum + item.portionGrams, 0)} g estimated total`,
      foodItems,
      caloriesKcal: rounded(totals.caloriesKcal, 0),
      energyKj: rounded(totals.caloriesKcal * 4.184, 0),
      proteinG: rounded(totals.proteinG),
      carbohydratesG: rounded(totals.carbohydratesG),
      fatG: rounded(totals.fatG),
      fiberG: rounded(totals.fiberG),
      sugarG: rounded(totals.sugarG),
      sodiumMg: rounded(totals.sodiumMg, 0),
      source: allFromUsda ? "usda" : "photo-estimate",
      confidence: allFromUsda ? "database" : "estimated",
      notes: this.photoNotes(productText(result.notes), allFromUsda, anyFromUsda)
    };
  }

  async lookupBarcode(code: string): Promise<NutritionFacts> {
    const normalizedCode = code.trim();
    if (!/^\d{8,14}$/.test(normalizedCode)) {
      throw new BadRequestException("Enter a valid product barcode with 8 to 14 digits.");
    }

    let response: Response;
    try {
      response = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(normalizedCode)}.json?fields=status,product_name,product_name_en,brands,quantity,serving_size,nutriments`,
        {
          headers: { "User-Agent": "SavorNutritionGuide/1.0 (food nutrition lookup)" },
          signal: AbortSignal.timeout(10_000)
        }
      );
    } catch {
      throw new BadGatewayException("Could not reach the product nutrition database.");
    }
    if (!response.ok) throw new BadGatewayException("The product nutrition database is unavailable.");

    let result: OpenFoodFactsResponse;
    try {
      result = await response.json() as OpenFoodFactsResponse;
    } catch {
      throw new BadGatewayException("The product nutrition database returned an invalid response.");
    }
    const product = result.product;
    if (result.status !== 1 || !product) {
      throw new NotFoundException("No food product was found for that barcode.");
    }
    const name = productText(product.product_name_en) ?? productText(product.product_name);
    if (!name) throw new NotFoundException("This barcode has no nutrition label in the product database.");

    const nutrients = product.nutriments;
    if (!nutrients) throw new NotFoundException("This product does not have nutrition details available.");

    const servingSize = productText(product.serving_size);
    const servingEnergyKcal = servingSize ? nutrient(nutrients, "energy-kcal_serving") : null;
    const servingEnergyKj = servingSize ? nutrient(nutrients, "energy-kj_serving") : null;
    const hasServingValues = servingEnergyKcal !== null || servingEnergyKj !== null;
    const energyKcal = hasServingValues
      ? servingEnergyKcal
      : nutrient(nutrients, "energy-kcal_100g");
    const energyKj = hasServingValues
      ? servingEnergyKj
      : nutrient(nutrients, "energy-kj_100g");
    const basis = hasServingValues ? "serving" : "100g";
    const sodium = nutrient(nutrients, `sodium_${basis}`);

    if (energyKcal === null && energyKj === null) {
      throw new NotFoundException("This product does not have calorie information available.");
    }
    const caloriesKcal = energyKcal ?? (energyKj === null ? null : energyKj / 4.184);
    const energyInKj = energyKj ?? (energyKcal === null ? null : energyKcal * 4.184);

    return {
      isFood: true,
      name,
      brand: productText(product.brands),
      servingSize: hasServingValues && servingSize ? servingSize : "Per 100 g",
      foodItems: [],
      caloriesKcal: rounded(caloriesKcal, 0),
      energyKj: rounded(energyInKj, 0),
      proteinG: rounded(nutrient(nutrients, `proteins_${basis}`)),
      carbohydratesG: rounded(nutrient(nutrients, `carbohydrates_${basis}`)),
      fatG: rounded(nutrient(nutrients, `fat_${basis}`)),
      fiberG: rounded(nutrient(nutrients, `fiber_${basis}`)),
      sugarG: rounded(nutrient(nutrients, `sugars_${basis}`)),
      sodiumMg: rounded(sodium === null ? null : sodium * 1000, 0),
      source: "barcode-label",
      confidence: "label",
      notes: `Values are taken from the product label (${basis}). Product data provided by Open Food Facts.`
    };
  }

  private parseVisionFood(value: unknown): VisionFood {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new BadGatewayException("The photo nutrition service returned an invalid food item.");
    }
    const item = value as Record<string, unknown>;
    const name = productText(item.name);
    const portionGrams = this.validEstimate(item.portionGrams, 2000);
    const caloriesKcal = this.validEstimate(item.caloriesKcal, 5000);
    if (!name || name.length > 120 || portionGrams === null || portionGrams === 0 || caloriesKcal === null) {
      throw new BadGatewayException("The photo nutrition service returned an invalid food item or portion.");
    }
    return {
      name,
      portionGrams,
      caloriesKcal,
      proteinG: this.validEstimate(item.proteinG, 500),
      carbohydratesG: this.validEstimate(item.carbohydratesG, 1000),
      fatG: this.validEstimate(item.fatG, 500),
      fiberG: this.validEstimate(item.fiberG, 300),
      sugarG: this.validEstimate(item.sugarG, 1000),
      sodiumMg: this.validEstimate(item.sodiumMg, 20_000)
    };
  }

  private async lookupUsdaFood(name: string, portionGrams: number): Promise<
    Omit<VisionFood, "name" | "portionGrams"> | null
  > {
    const apiKey = process.env.USDA_FDC_API_KEY?.trim();
    if (!apiKey) return null;

    const query = new URLSearchParams({
      api_key: apiKey,
      query: name,
      pageSize: "5",
      dataType: "Foundation,SR Legacy,Survey (FNDDS)"
    });
    let response: Response;
    try {
      response = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?${query}`, {
        signal: AbortSignal.timeout(10_000)
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new BadGatewayException("The USDA food database timed out. Please try again.");
      }
      throw new BadGatewayException("Could not connect to the USDA food database.");
    }
    if (response.status === 401 || response.status === 403) {
      throw new ServiceUnavailableException("The USDA FoodData Central API key is invalid or unavailable.");
    }
    if (response.status === 429) {
      throw new BadGatewayException("The USDA food database is busy. Please try again shortly.");
    }
    if (!response.ok) throw new BadGatewayException("The USDA food database is unavailable.");

    let payload: FdcSearchResponse;
    try {
      payload = await response.json() as FdcSearchResponse;
    } catch {
      throw new BadGatewayException("The USDA food database returned an invalid response.");
    }
    const food = payload.foods?.find((candidate) =>
      Array.isArray(candidate.foodNutrients) &&
      candidate.foodNutrients.some((nutrient) => nutrient.nutrientId === 1008)
    );
    if (!food?.foodNutrients) return null;

    const scale = portionGrams / 100;
    const per100g = (nutrientId: number) => {
      const value = food.foodNutrients?.find((entry) => entry.nutrientId === nutrientId)?.value;
      return optionalNumber(value);
    };
    const caloriesKcal = per100g(1008);
    if (caloriesKcal === null) return null;
    return {
      caloriesKcal: caloriesKcal * scale,
      proteinG: rounded(this.scaleNutrient(per100g(1003), scale)),
      carbohydratesG: rounded(this.scaleNutrient(per100g(1005), scale)),
      fatG: rounded(this.scaleNutrient(per100g(1004), scale)),
      fiberG: rounded(this.scaleNutrient(per100g(1079), scale)),
      sugarG: rounded(this.scaleNutrient(per100g(2000), scale)),
      sodiumMg: rounded(this.scaleNutrient(per100g(1093), scale), 0)
    };
  }

  private scaleNutrient(value: number | null, scale: number): number | null {
    return value === null ? null : value * scale;
  }

  private totalNutrition(items: NutritionFoodItem[]) {
    return Object.fromEntries(nutritionKeys.map((key) => [
      key,
      items.every((item) => item[key] !== null)
        ? items.reduce((sum, item) => sum + (item[key] ?? 0), 0)
        : null
    ])) as Record<(typeof nutritionKeys)[number], number | null>;
  }

  private photoNotes(note: string | null, allFromUsda: boolean, anyFromUsda: boolean): string {
    const sourceNote = allFromUsda
      ? "Nutrient values use USDA FoodData Central; image-based food identification and portion weights are estimates."
      : anyFromUsda
        ? "USDA FoodData Central values are used where a match was found; unmatched foods use AI estimates."
        : "Nutrition values are AI estimates. Set USDA_FDC_API_KEY on the API server to use USDA nutrient data.";
    return note ? `${note} ${sourceNote}` : sourceNote;
  }

  private getAssistantContent(payload: unknown): string {
    if (!payload || typeof payload !== "object" || !("choices" in payload)) {
      throw new BadGatewayException("The photo nutrition service returned an invalid response.");
    }
    const choices = payload.choices;
    if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object") {
      throw new BadGatewayException("The photo nutrition service returned an invalid response.");
    }
    const message = choices[0].message;
    if (!message || typeof message !== "object" || !("content" in message) || typeof message.content !== "string") {
      throw new BadGatewayException("The photo nutrition service returned an invalid response.");
    }
    return message.content;
  }

  private async getOpenAiErrorCode(response: Response): Promise<string | null> {
    try {
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== "object" || !("error" in payload)) return null;
      const error = payload.error;
      if (!error || typeof error !== "object") return null;
      if ("code" in error && typeof error.code === "string") return error.code;
      if ("type" in error && typeof error.type === "string") return error.type;
      return null;
    } catch {
      return null;
    }
  }

  private getRetryAfter(response: Response): number | null {
    const value = response.headers.get("retry-after");
    if (!value || !/^\d+$/.test(value)) return null;
    const seconds = Number(value);
    return Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 3600 ? seconds : null;
  }

  private validEstimate(value: unknown, maximum: number): number | null {
    const number = optionalNumber(value);
    return number !== null && number <= maximum ? number : null;
  }
}
