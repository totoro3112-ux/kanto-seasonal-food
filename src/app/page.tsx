"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import {
  filterFoods,
  getCurrentMonth,
  KANTO_PREFECTURES,
  type Food,
  type FoodCategory,
} from "@/data/foods";

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const CATEGORY_TABS: { id: FoodCategory | "all"; label: string }[] = [
  { id: "all", label: "すべて" },
  { id: "vegetable", label: "野菜" },
  { id: "fruit", label: "果物" },
];

const PREFECTURE_TABS: { id: string; label: string }[] = [
  { id: "all", label: "すべて" },
  ...KANTO_PREFECTURES.map((prefecture) => ({
    id: prefecture,
    label: prefecture,
  })),
];

const FAVORITES_STORAGE_KEY = "kanto-seasonal-food-favorites";

function readFavoriteIds(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((id): id is string => typeof id === "string");
  } catch {
    return [];
  }
}

export default function HomePage() {
  const [selectedMonth, setSelectedMonth] = useState<number | "all">(
    getCurrentMonth,
  );
  const [selectedCategory, setSelectedCategory] = useState<
    FoodCategory | "all"
  >("all");
  const [selectedPrefecture, setSelectedPrefecture] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFood, setSelectedFood] = useState<Food | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [favoritesReady, setFavoritesReady] = useState(false);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);

  useEffect(() => {
    setFavoriteIds(readFavoriteIds());
    setFavoritesReady(true);
  }, []);

  useEffect(() => {
    if (!favoritesReady) {
      return;
    }

    window.localStorage.setItem(
      FAVORITES_STORAGE_KEY,
      JSON.stringify(favoriteIds),
    );
  }, [favoriteIds, favoritesReady]);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const items = useMemo(() => {
    const filtered = filterFoods({
      selectedMonth,
      selectedCategory,
      selectedPrefecture,
      searchQuery,
    });

    if (!showFavoritesOnly) {
      return filtered;
    }

    return filtered.filter((food) => favoriteIdSet.has(food.id));
  }, [
    selectedMonth,
    selectedCategory,
    selectedPrefecture,
    searchQuery,
    showFavoritesOnly,
    favoriteIdSet,
  ]);

  function toggleFavorite(foodId: string) {
    if (!favoritesReady) {
      return;
    }

    setFavoriteIds((current) =>
      current.includes(foodId)
        ? current.filter((id) => id !== foodId)
        : [...current, foodId],
    );
  }

  function resetFilters() {
    setSelectedMonth(getCurrentMonth());
    setSelectedCategory("all");
    setSelectedPrefecture("all");
    setSearchQuery("");
    setShowFavoritesOnly(false);
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="space-y-3">
        <h1 className="font-serif text-3xl leading-tight text-stone-900 sm:text-4xl">
          関東の旬食材ナビ
        </h1>
        <p className="max-w-2xl text-sm leading-7 text-stone-600">
          千葉・茨城・群馬・埼玉・栃木・神奈川・東京で、今がおいしい野菜と果物を探せます。
        </p>
      </header>

      <section className="space-y-4" aria-label="絞り込み">
        <div>
          <label
            htmlFor="food-search"
            className="mb-2 block text-xs font-medium text-stone-500"
          >
            キーワード検索
          </label>
          <div className="relative max-w-md">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-stone-400">
              <SearchIcon />
            </span>
            <input
              id="food-search"
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="食材名や説明文で検索"
              autoComplete="off"
              className="w-full rounded-full border-0 bg-white py-2.5 pr-11 pl-10 text-sm text-stone-800 ring-1 ring-stone-200 outline-none placeholder:text-stone-400 focus:ring-2 focus:ring-emerald-600"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-2 flex items-center rounded-full px-2 text-stone-400 hover:text-stone-700"
                aria-label="検索キーワードをクリア"
              >
                <ClearIcon />
              </button>
            ) : null}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-stone-500">月で探す</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedMonth("all")}
              aria-pressed={selectedMonth === "all"}
              className={`min-w-14 rounded-full px-3 py-2 text-sm font-medium transition ${
                selectedMonth === "all"
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-emerald-50"
              }`}
            >
              すべて
            </button>
            {MONTHS.map((value) => {
              const selected = value === selectedMonth;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setSelectedMonth(value)}
                  aria-pressed={selected}
                  className={`min-w-14 rounded-full px-3 py-2 text-sm font-medium transition ${
                    selected
                      ? "bg-emerald-700 text-white shadow-sm"
                      : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-emerald-50"
                  }`}
                >
                  {value}月
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-stone-500">種類</p>
          <div className="flex flex-wrap gap-2">
            {CATEGORY_TABS.map((tab) => {
              const selected = tab.id === selectedCategory;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedCategory(tab.id)}
                  aria-pressed={selected}
                  className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                    selected
                      ? "bg-orange-500 text-white shadow-sm"
                      : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-orange-50"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-stone-500">都県</p>
          <div className="flex flex-wrap gap-2">
            {PREFECTURE_TABS.map((tab) => {
              const selected = tab.id === selectedPrefecture;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedPrefecture(tab.id)}
                  aria-pressed={selected}
                  className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                    selected
                      ? "bg-orange-500 text-white shadow-sm"
                      : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-emerald-50"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-stone-500">お気に入り</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowFavoritesOnly((current) => !current)}
              aria-pressed={showFavoritesOnly}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                showFavoritesOnly
                  ? "bg-amber-500 text-white shadow-sm"
                  : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-amber-50"
              }`}
            >
              お気に入りのみ
              <span className="ml-1.5 tabular-nums">
                {favoritesReady ? favoriteIds.length : 0}
              </span>
            </button>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600">
          {items.length}件の旬食材を表示中
          {showFavoritesOnly ? "（お気に入り）" : ""}
        </p>
        <button
          type="button"
          onClick={resetFilters}
          className="rounded-full bg-white px-4 py-2 text-sm font-medium text-stone-700 ring-1 ring-stone-200 hover:bg-orange-50"
        >
          条件をリセット
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-orange-200 bg-white/80 px-6 py-12 text-center">
          <p className="font-serif text-xl text-stone-800">
            該当する食材が見つかりませんでした
          </p>
          <p className="mt-2 text-sm text-stone-500">
            {showFavoritesOnly
              ? "お気に入りの条件を外すか、キーワードや月、種類、都県を変えて探してみてください。"
              : "キーワードや月、種類、都県の条件を変えて、もう一度探してみてください。"}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((food) => (
            <FoodCard
              key={food.id}
              food={food}
              isFavorite={favoriteIdSet.has(food.id)}
              favoriteReady={favoritesReady}
              onSelect={setSelectedFood}
              onToggleFavorite={() => toggleFavorite(food.id)}
            />
          ))}
        </div>
      )}

      {selectedFood ? (
        <FoodDetailModal
          food={selectedFood}
          isFavorite={favoriteIdSet.has(selectedFood.id)}
          favoriteReady={favoritesReady}
          onClose={() => setSelectedFood(null)}
          onToggleFavorite={() => toggleFavorite(selectedFood.id)}
        />
      ) : null}
    </div>
  );
}

function SearchIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="h-4 w-4"
      aria-hidden
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function ClearIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="h-4 w-4"
      aria-hidden
    >
      <path d="M6 6 18 18M18 6 6 18" />
    </svg>
  );
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      className="h-5 w-5"
      aria-hidden
    >
      <path d="M12 3.5 14.9 9l6.1.9-4.4 4.3 1 6.1L12 17.8 6.4 20.3l1-6.1L3 9.9 9.1 9 12 3.5Z" />
    </svg>
  );
}

function FavoriteButton({
  foodName,
  pressed,
  disabled,
  onToggle,
  className = "",
}: {
  foodName: string;
  pressed: boolean;
  disabled?: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      aria-pressed={pressed}
      aria-label={
        pressed
          ? `${foodName}をお気に入りから外す`
          : `${foodName}をお気に入りに追加`
      }
      className={`rounded-full p-2 transition disabled:opacity-50 ${
        pressed
          ? "bg-amber-100 text-amber-500 hover:bg-amber-200"
          : "bg-white/90 text-stone-400 hover:bg-amber-50 hover:text-amber-500"
      } ${className}`}
    >
      <StarIcon filled={pressed} />
    </button>
  );
}

function FoodThumb({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  return (
    <span className="relative block h-14 w-14 overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-50 to-orange-50">
      {failed ? null : (
        <Image
          src={src}
          alt={alt}
          fill
          sizes="56px"
          className="object-cover"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

function getFoodImageSrc(food: Food): string | null {
  const path = food.imagePath ?? food.image;
  return path ? path : null;
}

function FoodCard({
  food,
  isFavorite,
  favoriteReady,
  onSelect,
  onToggleFavorite,
}: {
  food: Food;
  isFavorite: boolean;
  favoriteReady: boolean;
  onSelect: (food: Food) => void;
  onToggleFavorite: () => void;
}) {
  const isVegetable = food.category === "vegetable";
  const imageSrc = getFoodImageSrc(food);

  const titleId = `food-card-title-${food.id}`;

  return (
    <article className="relative flex h-full flex-col rounded-2xl border border-orange-100 bg-white p-5 shadow-sm shadow-orange-950/5 transition hover:-translate-y-1 hover:border-emerald-400 hover:shadow-lg">
      <button
        type="button"
        onClick={() => onSelect(food)}
        className="absolute inset-0 z-0 cursor-pointer rounded-2xl"
        aria-labelledby={titleId}
      />
      <div className="relative z-10 flex items-start justify-between gap-3">
        <span className="pointer-events-none">
          {imageSrc ? (
            <FoodThumb src={imageSrc} alt={food.name} />
          ) : (
            <span
              className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-50 to-orange-50 text-3xl"
              aria-hidden
            >
              {food.imageEmoji ?? "🍽️"}
            </span>
          )}
        </span>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${
              isVegetable
                ? "bg-emerald-50 text-emerald-800"
                : "bg-orange-50 text-orange-800"
            }`}
          >
            {isVegetable ? "野菜" : "果物"}
          </span>
          <FavoriteButton
            foodName={food.name}
            pressed={isFavorite}
            disabled={!favoriteReady}
            onToggle={onToggleFavorite}
            className="shadow-sm ring-1 ring-stone-200"
          />
        </div>
      </div>
      <h2
        id={titleId}
        className="pointer-events-none relative z-10 mt-4 font-serif text-2xl text-stone-900"
      >
        {food.name}
      </h2>
      <p className="pointer-events-none relative z-10 mt-2 text-xs font-medium text-emerald-800">
        主な産地：{food.prefectures.join("・")}
      </p>
      <p className="pointer-events-none relative z-10 mt-3 flex-1 text-sm leading-6 text-stone-600">
        {food.description}
      </p>
      <div className="pointer-events-none relative z-10 mt-4 flex flex-wrap gap-1.5">
        {food.months.map((value) => (
          <span
            key={value}
            className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] text-orange-800"
          >
            {value}月
          </span>
        ))}
      </div>
    </article>
  );
}

function FoodDetailModal({
  food,
  isFavorite,
  favoriteReady,
  onClose,
  onToggleFavorite,
}: {
  food: Food;
  isFavorite: boolean;
  favoriteReady: boolean;
  onClose: () => void;
  onToggleFavorite: () => void;
}) {
  const isVegetable = food.category === "vegetable";
  const imageSrc = getFoodImageSrc(food);
  const titleId = `food-dialog-${food.id}`;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
          <FavoriteButton
            foodName={food.name}
            pressed={isFavorite}
            disabled={!favoriteReady}
            onToggle={onToggleFavorite}
            className="shadow-sm ring-1 ring-stone-200"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/90 p-2 text-stone-500 shadow-sm hover:bg-white hover:text-stone-700"
            aria-label="詳細を閉じる"
          >
            <ClearIcon />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
        {imageSrc ? (
          <div className="relative mb-5 aspect-[4/3] overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-50 to-orange-50">
            <Image
              src={imageSrc}
              alt={food.name}
              fill
              sizes="(max-width: 512px) 100vw, 512px"
              className="object-cover"
            />
          </div>
        ) : (
          <div className="mb-5 flex aspect-[4/3] items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-50 to-orange-50 text-7xl">
            {food.imageEmoji ?? "🍽️"}
          </div>
        )}

        <div className="flex items-start justify-between gap-3 pr-24">
          <h2 id={titleId} className="font-serif text-3xl text-stone-900">
            {food.name}
          </h2>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
              isVegetable
                ? "bg-emerald-50 text-emerald-800"
                : "bg-orange-50 text-orange-800"
            }`}
          >
            {isVegetable ? "野菜" : "果物"}
          </span>
        </div>

        <p className="mt-3 text-sm font-medium text-emerald-800">
          主な産地：{food.prefectures.join("・")}
        </p>

        <div className="mt-5">
          <p className="mb-2 text-xs font-medium text-stone-500">旬カレンダー</p>
          <div className="grid grid-cols-6 gap-2">
            {MONTHS.map((month) => {
              const inSeason = food.months.includes(month);
              return (
                <span
                  key={month}
                  className={`rounded-full px-2 py-1 text-center text-xs font-medium ${
                    inSeason
                      ? "bg-emerald-700 text-white"
                      : "bg-stone-100 text-stone-400"
                  }`}
                >
                  {month}月
                </span>
              );
            })}
          </div>
        </div>

        <p className="mt-5 text-sm leading-7 text-stone-600">{food.description}</p>

        {food.youtubeId ? (
          <div className="mt-5 aspect-video w-full overflow-hidden rounded-xl">
            <iframe
              src={`https://www.youtube.com/embed/${food.youtubeId}`}
              title={`${food.name} の関連動画`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
        ) : null}
        </div>
      </div>
    </div>
  );
}
