// The three-letter codes tennis uses (IOC style) to the two-letter ones the
// flag files are named by. Covers every nation with ranked players and then some.
const PAIRS =
  'ALB:al ALG:dz AND:ad ANG:ao ANT:ag ARG:ar ARM:am ARU:aw AUS:au AUT:at AZE:az BAH:bs BAN:bd BAR:bb BDI:bi BEL:be BEN:bj BER:bm BIH:ba BLR:by BOL:bo BOT:bw BRA:br BRN:bh BUL:bg CAN:ca CHI:cl CHN:cn CIV:ci CMR:cm COL:co CRC:cr CRO:hr CUB:cu CYP:cy CZE:cz DEN:dk DOM:do ECU:ec EGY:eg ESA:sv ESP:es EST:ee FIN:fi FRA:fr GAB:ga GBR:gb GEO:ge GER:de GHA:gh GRE:gr GUA:gt HAI:ht HKG:hk HON:hn HUN:hu INA:id IND:in IRI:ir IRL:ie IRQ:iq ISL:is ISR:il ITA:it JAM:jm JOR:jo JPN:jp KAZ:kz KEN:ke KGZ:kg KOR:kr KOS:xk KSA:sa KUW:kw LAT:lv LBN:lb LIE:li LTU:lt LUX:lu MAD:mg MAR:ma MAS:my MDA:md MEX:mx MKD:mk MLT:mt MNE:me MON:mc NAM:na NED:nl NGR:ng NOR:no NZL:nz OMA:om PAK:pk PAN:pa PAR:py PER:pe PHI:ph POL:pl POR:pt PUR:pr QAT:qa ROU:ro RSA:za RUS:ru SEN:sn SGP:sg SLO:si SMR:sm SRB:rs SRI:lk SUI:ch SVK:sk SWE:se SYR:sy THA:th TOG:tg TPE:tw TTO:tt TUN:tn TUR:tr UAE:ae UGA:ug UKR:ua URU:uy USA:us UZB:uz VEN:ve VIE:vn ZIM:zw'
export const IOC_TO_ISO: Record<string, string> = Object.fromEntries(PAIRS.split(' ').map(p => p.split(':') as [string, string]))

let names: Intl.DisplayNames | null = null
/** "au" → "Australia". */
export function countryName(iso: string): string {
  try {
    names ??= new Intl.DisplayNames(['en-AU'], { type: 'region' })
    return names.of(iso.toUpperCase()) ?? iso.toUpperCase()
  } catch {
    return iso.toUpperCase()
  }
}
