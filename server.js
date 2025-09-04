#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ErrorCode,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import axios from "axios";

// Alpha Vantage API key - replace with your actual key
const API_KEY = process.env.ALPHA_VANTAGE_API_KEY || "YOUR_API_KEY_HERE";
const BASE_URL = "https://www.alphavantage.co/query";

class FinancialIntelligenceMCPServer {
  constructor() {
    this.server = new Server(
      {
        name: "financial-intelligence-server",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupToolHandlers();
    this.setupErrorHandling();
  }

  setupErrorHandling() {
    this.server.onerror = (error) => console.error("[MCP Error]", error);
    process.on("SIGINT", async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  setupToolHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: "get_stock_quote",
          description: "Get real-time stock quote with comprehensive data including price, volume, and market stats",
          inputSchema: {
            type: "object",
            properties: {
              symbol: {
                type: "string",
                description: "Stock ticker symbol (e.g., AAPL, GOOGL, TSLA)",
              },
            },
            required: ["symbol"],
          },
        },
        {
          name: "get_company_overview",
          description: "Get detailed company fundamentals including financials, ratios, and business description",
          inputSchema: {
            type: "object",
            properties: {
              symbol: {
                type: "string",
                description: "Stock ticker symbol (e.g., AAPL, GOOGL, TSLA)",
              },
            },
            required: ["symbol"],
          },
        },
        {
          name: "get_technical_analysis",
          description: "Get technical indicators like SMA, EMA, RSI for trading analysis",
          inputSchema: {
            type: "object",
            properties: {
              symbol: {
                type: "string",
                description: "Stock ticker symbol",
              },
              indicator: {
                type: "string",
                enum: ["SMA", "EMA", "RSI", "MACD"],
                description: "Technical indicator to calculate",
              },
              time_period: {
                type: "number",
                description: "Time period for calculation (default: 14)",
                default: 14,
              },
            },
            required: ["symbol", "indicator"],
          },
        },
        {
          name: "get_crypto_price",
          description: "Get real-time cryptocurrency prices in USD",
          inputSchema: {
            type: "object",
            properties: {
              symbol: {
                type: "string",
                description: "Crypto symbol (e.g., BTC, ETH, ADA)",
              },
            },
            required: ["symbol"],
          },
        },
        {
          name: "get_market_sentiment",
          description: "Get market sentiment and news analysis for a stock",
          inputSchema: {
            type: "object",
            properties: {
              symbol: {
                type: "string",
                description: "Stock ticker symbol",
              },
            },
            required: ["symbol"],
          },
        },
      ],
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case "get_stock_quote":
            return await this.getStockQuote(args.symbol);
          case "get_company_overview":
            return await this.getCompanyOverview(args.symbol);
          case "get_technical_analysis":
            return await this.getTechnicalAnalysis(
              args.symbol,
              args.indicator,
              args.time_period || 14
            );
          case "get_crypto_price":
            return await this.getCryptoPrice(args.symbol);
          case "get_market_sentiment":
            return await this.getMarketSentiment(args.symbol);
          default:
            throw new McpError(
              ErrorCode.MethodNotFound,
              `Unknown tool: ${name}`
            );
        }
      } catch (error) {
        throw new McpError(
          ErrorCode.InternalError,
          `Error executing ${name}: ${error.message}`
        );
      }
    });
  }

  async makeAPICall(params) {
    try {
      const response = await axios.get(BASE_URL, {
        params: { ...params, apikey: API_KEY },
        timeout: 10000,
      });

      if (response.data["Error Message"]) {
        throw new Error(response.data["Error Message"]);
      }
      if (response.data["Information"]) {
        throw new Error(response.data["Information"]);
      }

      return response.data;
    } catch (error) {
      throw new Error(`API request failed: ${error.message}`);
    }
  }

  async getStockQuote(symbol) {
    const data = await this.makeAPICall({
      function: "GLOBAL_QUOTE",
      symbol: symbol.toUpperCase(),
    });

    const quote = data["Global Quote"];
    if (!quote) {
      throw new Error("Invalid symbol or no data available");
    }

    const analysis = {
      symbol: quote["01. symbol"],
      price: parseFloat(quote["05. price"]),
      change: parseFloat(quote["09. change"]),
      changePercent: quote["10. change percent"],
      volume: parseInt(quote["06. volume"]),
      high: parseFloat(quote["03. high"]),
      low: parseFloat(quote["04. low"]),
      previousClose: parseFloat(quote["08. previous close"]),
      tradingDay: quote["07. latest trading day"],
    };

    return {
      content: [
        {
          type: "text",
          text: `📈 **${analysis.symbol} Stock Quote**

**Current Price:** $${analysis.price}
**Change:** ${analysis.change} (${analysis.changePercent})
**Volume:** ${analysis.volume.toLocaleString()}
**Day Range:** $${analysis.low} - $${analysis.high}
**Previous Close:** $${analysis.previousClose}
**Trading Day:** ${analysis.tradingDay}

**Analysis:** ${analysis.change >= 0 ? "📈 Positive momentum" : "📉 Negative momentum"} with ${Math.abs(analysis.change/analysis.previousClose * 100).toFixed(2)}% move from previous close.`,
        },
      ],
    };
  }

  async getCompanyOverview(symbol) {
    const data = await this.makeAPICall({
      function: "OVERVIEW",
      symbol: symbol.toUpperCase(),
    });

    if (!data.Symbol) {
      throw new Error("Company not found or invalid symbol");
    }

    return {
      content: [
        {
          type: "text",
          text: `🏢 **${data.Name} (${data.Symbol})**

**Sector:** ${data.Sector}
**Industry:** ${data.Industry}
**Market Cap:** $${parseFloat(data.MarketCapitalization).toLocaleString()}
**P/E Ratio:** ${data.PERatio}
**P/B Ratio:** ${data.PriceToBookRatio}
**Dividend Yield:** ${data.DividendYield}
**52 Week High:** $${data["52WeekHigh"]}
**52 Week Low:** $${data["52WeekLow"]}

**Description:** ${data.Description?.substring(0, 300)}...

**Investment Metrics:**
- ROE: ${data.ReturnOnEquityTTM}
- Profit Margin: ${data.ProfitMargin}
- Beta: ${data.Beta}`,
        },
      ],
    };
  }

  async getTechnicalAnalysis(symbol, indicator, timePeriod) {
    const functionMap = {
      SMA: "SMA",
      EMA: "EMA",
      RSI: "RSI",
      MACD: "MACD",
    };

    const data = await this.makeAPICall({
      function: functionMap[indicator],
      symbol: symbol.toUpperCase(),
      interval: "daily",
      time_period: timePeriod,
      series_type: "close",
    });

    const key = `Technical Analysis: ${indicator}`;
    const technicalData = data[key];

    if (!technicalData) {
      throw new Error("Technical analysis data not available");
    }

    const latestDate = Object.keys(technicalData)[0];
    const latestValue = technicalData[latestDate];

    let analysis = "";
    if (indicator === "RSI") {
      const rsi = parseFloat(latestValue.RSI);
      analysis = rsi > 70 ? "🔴 Overbought" : rsi < 30 ? "🟢 Oversold" : "🟡 Neutral";
    }

    return {
      content: [
        {
          type: "text",
          text: `📊 **${symbol.toUpperCase()} Technical Analysis - ${indicator}**

**Latest Date:** ${latestDate}
**Value:** ${JSON.stringify(latestValue, null, 2)}
**Signal:** ${analysis}

**Trading Insight:** Use this ${indicator} data to inform your trading strategy. Combined with other indicators for best results.`,
        },
      ],
    };
  }

  async getCryptoPrice(symbol) {
    const data = await this.makeAPICall({
      function: "CURRENCY_EXCHANGE_RATE",
      from_currency: symbol.toUpperCase(),
      to_currency: "USD",
    });

    const rate = data["Realtime Currency Exchange Rate"];
    if (!rate) {
      throw new Error("Cryptocurrency not found");
    }

    return {
      content: [
        {
          type: "text",
          text: `💰 **${rate["2. From_Currency Name"]} Price**

**Current Price:** $${parseFloat(rate["5. Exchange Rate"]).toFixed(2)}
**Last Refresh:** ${rate["6. Last Refreshed"]}
**Timezone:** ${rate["7. Time Zone"]}

📈 **${symbol.toUpperCase()}/USD** exchange rate provided by Alpha Vantage`,
        },
      ],
    };
  }

  async getMarketSentiment(symbol) {
    const data = await this.makeAPICall({
      function: "NEWS_SENTIMENT",
      tickers: symbol.toUpperCase(),
      limit: 5,
    });

    if (!data.feed || data.feed.length === 0) {
      throw new Error("No sentiment data available");
    }

    const sentiment = data.overall_sentiment_score;
    const sentimentLabel = sentiment > 0.1 ? "🟢 Bullish" : sentiment < -0.1 ? "🔴 Bearish" : "🟡 Neutral";

    const topNews = data.feed.slice(0, 3).map(article => 
      `• ${article.title} (${new Date(article.time_published).toLocaleDateString()})`
    ).join('\n');

    return {
      content: [
        {
          type: "text",
          text: `📰 **${symbol.toUpperCase()} Market Sentiment Analysis**

**Overall Sentiment:** ${sentimentLabel} (${sentiment.toFixed(3)})

**Recent News:**
${topNews}

**Analysis:** Market sentiment is currently ${sentimentLabel.split(' ')[1].toLowerCase()} based on recent news and social media activity.`,
        },
      ],
    };
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("Financial Intelligence MCP Server running on stdio");
  }
}

const server = new FinancialIntelligenceMCPServer();
server.run().catch(console.error);