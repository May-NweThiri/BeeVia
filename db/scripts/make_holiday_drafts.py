"""Write shared holiday draft files for every region the holidays library supports."""

from __future__ import annotations

import json
from pathlib import Path

import holidays
from holidays.registry import COUNTRIES

YEARS = (2026, 2027, 2028)
OUT = Path(__file__).resolve().parents[1] / "holiday-drafts"


def country_names() -> dict[str, str]:
    names: dict[str, str] = {}
    for item in COUNTRIES.values():
        class_name, alpha2 = item[0], item[1]
        label = "".join((" " + ch if ch.isupper() and i else ch) for i, ch in enumerate(class_name)).strip()
        names[alpha2] = label.replace("Islands", "Islands")
    names["MM"] = "Myanmar"
    names["US"] = "United States"
    names["GB"] = "United Kingdom"
    names["KR"] = "South Korea"
    names["KP"] = "North Korea"
    names["RU"] = "Russia"
    names["VN"] = "Vietnam"
    names["LA"] = "Laos"
    names["CZ"] = "Czechia"
    return names


def holiday_rows(calendar: holidays.HolidayBase) -> list[dict[str, str]]:
    rows = []
    for day, name in sorted(calendar.items()):
        for part in str(name).split("; "):
            rows.append({"date": day.isoformat(), "name": part})
    return rows


def write_region(code: str, name: str, loader) -> None:
    years = {}
    for year in YEARS:
        years[str(year)] = holiday_rows(loader(year))
    (OUT / f"{code}.json").write_text(
        json.dumps({"region": code, "name": name, "years": years}, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    names = country_names()
    supported = holidays.list_supported_countries(include_aliases=False)
    index = []

    for country, subdivs in sorted(supported.items()):
        country_name = names.get(country, country)
        try:
            # Myanmar dates are kept by hand from the official gazette.
            if country == "MM":
                index.append({"code": country, "name": country_name})
                continue
            write_region(
                country,
                country_name,
                lambda year, country=country: holidays.country_holidays(
                    country, years=year, language="en_US"
                ),
            )
            index.append({"code": country, "name": country_name})
        except Exception as error:  # noqa: BLE001
            print(f"skip {country}: {error}")
            continue

        for subdiv in subdivs:
            code = f"{country}-{subdiv}"
            label = f"{country_name}, {subdiv}"
            try:
                write_region(
                    code,
                    label,
                    lambda year, country=country, subdiv=subdiv: holidays.country_holidays(
                        country, subdiv=subdiv, years=year, language="en_US"
                    ),
                )
                index.append({"code": code, "name": label})
            except Exception as error:  # noqa: BLE001
                print(f"skip {code}: {error}")

    (OUT / "index.json").write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(index)} regions to {OUT}")


if __name__ == "__main__":
    main()
