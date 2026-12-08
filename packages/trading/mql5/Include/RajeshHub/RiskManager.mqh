#ifndef __RAJESHHUB_RISKMANAGER_MQH__
#define __RAJESHHUB_RISKMANAGER_MQH__

#include "TradeUtils.mqh"

// Pip-based sizing, kept for existing EAs. Prefer LotsForRisk() below for new code:
// "pips" are ambiguous on gold, indices and some crosses, and NormalizeVolume()
// rounds to the nearest step and up to the broker minimum, which can risk more than asked.
double CalcLotByRisk(const string symbol,double riskPercent,double slPips)
  {
   double minVol=SymbolInfoDouble(symbol,SYMBOL_VOLUME_MIN);
   if(slPips<=0.0) return minVol;

   double tickValue=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_VALUE);
   double tickSize=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);
   if(tickSize<=0.0) return minVol;

   double pipValuePerLot=tickValue*(PipSize(symbol)/tickSize);
   if(pipValuePerLot<=0.0) return minVol;

   double balance=AccountInfoDouble(ACCOUNT_BALANCE);
   double riskAmount=balance*(riskPercent/100.0);
   double lots=riskAmount/(slPips*pipValuePerLot);

   return NormalizeVolume(symbol,lots);
  }

// Lots so that a stop-out at `sl` loses at most `riskMoney` (account currency) when
// entering at `price`. Works from the price distance with OrderCalcProfit (tick value /
// tick size as a fallback), so gold, indices and cross pairs are sized correctly.
// Rounds DOWN to the volume step and caps at min(broker max, maxLots). Never rounds up to
// the broker minimum: returns 0 and fills `why` when even the minimum lot would risk more.
//   string why;
//   double lots=LotsForRisk(_Symbol,true,ask,sl,AccountInfoDouble(ACCOUNT_BALANCE)*0.01,5.0,why);
//   if(lots<=0) Print("skip: ",why);
double LotsForRisk(const string symbol,const bool isBuy,const double price,const double sl,
                   const double riskMoney,const double maxLots,string &why)
  {
   why="";
   double lossPerLot=0.0;
   if(!OrderCalcProfit(isBuy ? ORDER_TYPE_BUY : ORDER_TYPE_SELL,symbol,1.0,price,sl,lossPerLot) || lossPerLot==0.0)
     {
      double tickValue=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_VALUE_LOSS);
      double tickSize=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);
      if(tickValue<=0.0 || tickSize<=0.0)
        {
         why="no tick value for "+symbol;
         return 0.0;
        }
      lossPerLot=MathAbs(price-sl)/tickSize*tickValue;
     }
   lossPerLot=MathAbs(lossPerLot);
   if(lossPerLot<=0.0)
     {
      why="stop distance is zero";
      return 0.0;
     }
   double step=SymbolInfoDouble(symbol,SYMBOL_VOLUME_STEP);
   double minVol=SymbolInfoDouble(symbol,SYMBOL_VOLUME_MIN);
   double maxVol=SymbolInfoDouble(symbol,SYMBOL_VOLUME_MAX);
   if(step<=0.0) step=0.01;
   double lots=MathFloor(riskMoney/lossPerLot/step+1e-9)*step;
   lots=MathMin(lots,MathMin(maxVol,maxLots));
   if(lots<minVol-1e-9)
     {
      why=StringFormat("risk %.2f is below the minimum lot %.2f (needs %.2f)",riskMoney,minVol,minVol*lossPerLot);
      return 0.0;
     }
   int volDigits=(int)MathMax(0,MathCeil(-MathLog10(step)-1e-9));
   return NormalizeDouble(lots,volDigits);
  }

#endif
