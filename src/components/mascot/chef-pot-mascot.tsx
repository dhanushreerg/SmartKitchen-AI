"use client";

import { cn } from "@/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { useState } from "react";

const MASCOT_TIPS = [
  "Hi! I'm Chef Pip! Tell me what's in your fridge and let's cook!",
  "Using ingredients before they expire makes your kitchen happier!",
  "Missing milk or butter? I know smart swaps for every recipe!",
  "Snap a fridge photo anytime and I'll spot your ingredients!",
  "Combine Vegetarian + High-Protein + Quick Meals in one tap!",
];

export type MascotMood = "wave" | "happy" | "simmer" | "excited";

interface ChefPipMascotProps {
  message?: string;
  mood?: MascotMood;
  size?: "sm" | "md" | "lg";
  bubblePosition?: "right" | "top" | "left";
  interactive?: boolean;
  className?: string;
}

export function ChefPipMascot({
  message,
  mood = "wave",
  size = "md",
  bubblePosition = "right",
  interactive = true,
  className,
}: ChefPipMascotProps) {
  const prefersReducedMotion = useReducedMotion();
  const [tipIndex, setTipIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  const activeMessage = message ?? MASCOT_TIPS[tipIndex];

  const dimensions =
    size === "sm"
      ? "h-14 w-14"
      : size === "lg"
        ? "h-24 w-24 sm:h-28 sm:w-28"
        : "h-20 w-20";

  function handleClick() {
    if (!interactive) return;
    setTipIndex((prev) => (prev + 1) % MASCOT_TIPS.length);
  }

  return (
    <div
      className={cn(
        "inline-flex items-center gap-3",
        bubblePosition === "top" && "flex-col-reverse items-center text-center",
        bubblePosition === "left" && "flex-row-reverse",
        className,
      )}
    >
      <motion.button
        type="button"
        onClick={handleClick}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        aria-label="Chef Pip cooking assistant mascot"
        whileHover={prefersReducedMotion ? undefined : { scale: 1.06 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
        animate={
          prefersReducedMotion
            ? undefined
            : mood === "simmer"
              ? { y: [0, -3, 0], rotate: [-1.5, 1.5, -1.5] }
              : { y: [0, -5, 0] }
        }
        transition={{
          duration: mood === "simmer" ? 1.4 : 3.2,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        className={cn(
          "relative shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F47B43]",
          dimensions,
        )}
      >
        <svg
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full drop-shadow-[0_10px_18px_rgba(240,100,36,0.22)]"
          role="img"
          aria-hidden="true"
        >
          {/* Soft warm glow */}
          <circle cx="60" cy="66" r="46" fill="#FFE1CF" fillOpacity="0.65" />

          {/* Gentle steam wisps */}
          <motion.path
            d="M44 22C42 17 46 13 44 8"
            stroke="#F47B43"
            strokeWidth="2.5"
            strokeLinecap="round"
            animate={
              prefersReducedMotion
                ? undefined
                : { opacity: [0.3, 0.85, 0.3], y: [2, -3, 2] }
            }
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.path
            d="M76 20C74 15 78 11 76 6"
            stroke="#6AA57A"
            strokeWidth="2.5"
            strokeLinecap="round"
            animate={
              prefersReducedMotion
                ? undefined
                : { opacity: [0.35, 0.9, 0.35], y: [2, -4, 2] }
            }
            transition={{
              duration: 2.6,
              delay: 0.5,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          />

          {/* Cute Chef Hat / Lid */}
          <motion.g
            animate={
              prefersReducedMotion
                ? undefined
                : mood === "simmer" || isHovered
                  ? { rotate: [-3, 3, -3], y: [0, -2, 0] }
                  : { rotate: [0, 1.5, 0] }
            }
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            style={{ transformOrigin: "60px 42px" }}
          >
            <path
              d="M36 40C31 38 29 31 34 26C38 22 44 23 46 25C49 19 57 17 63 20C68 18 76 20 78 26C84 25 89 31 86 37C84 40 81 41 78 41H36Z"
              fill="#FFFCF7"
              stroke="#30231D"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <rect
              x="35"
              y="39"
              width="50"
              height="8"
              rx="4"
              fill="#F47B43"
              stroke="#30231D"
              strokeWidth="2.4"
            />
            {/* Tiny sage leaf tucked in hatband */}
            <path
              d="M77 38C81 32 88 32 90 36C86 41 80 41 77 38Z"
              fill="#7BB686"
              stroke="#30231D"
              strokeWidth="2"
            />
          </motion.g>

          {/* Left Pot Ear Handle */}
          <path
            d="M25 58H17C14.5 58 13 60 13 62.5C13 65 14.8 67 17.5 67H26"
            stroke="#30231D"
            strokeWidth="3.2"
            strokeLinecap="round"
          />

          {/* Right Waving Arm + Wooden Spoon */}
          <motion.g
            animate={
              prefersReducedMotion
                ? undefined
                : mood === "wave" || mood === "excited" || isHovered
                  ? { rotate: [0, 18, -8, 16, 0] }
                  : { rotate: [0, 6, 0] }
            }
            transition={{
              duration: isHovered ? 1.1 : 2.5,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            style={{ transformOrigin: "92px 64px" }}
          >
            {/* Wooden spoon */}
            <line
              x1="96"
              y1="62"
              x2="108"
              y2="40"
              stroke="#C97B42"
              strokeWidth="3.8"
              strokeLinecap="round"
            />
            <ellipse
              cx="110"
              cy="36"
              rx="5.5"
              ry="7.5"
              transform="rotate(24 110 36)"
              fill="#E29A5C"
              stroke="#30231D"
              strokeWidth="2.2"
            />
            {/* Cute waving mitt */}
            <circle
              cx="98"
              cy="59"
              r="5.5"
              fill="#F06424"
              stroke="#30231D"
              strokeWidth="2.2"
            />
          </motion.g>

          {/* Terracotta Pot Body */}
          <path
            d="M26 48H94V73C94 90.1208 80.1208 104 63 104H57C39.8792 104 26 90.1208 26 73V48Z"
            fill="url(#potGradient)"
            stroke="#30231D"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />

          {/* Pot Rim Highlight */}
          <rect
            x="23"
            y="46"
            width="74"
            height="7"
            rx="3.5"
            fill="#F69363"
            stroke="#30231D"
            strokeWidth="2.5"
          />

          {/* Glossy Belly Highlight */}
          <path
            d="M34 60C34 68 36 78 42 85"
            stroke="#FFD6BF"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.7"
          />

          {/* Cute Eyes */}
          {mood === "excited" || isHovered ? (
            <>
              <path
                d="M44 68C45.8 64.5 49.5 64.5 51.3 68"
                stroke="#30231D"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <path
                d="M68.7 68C70.5 64.5 74.2 64.5 76 68"
                stroke="#30231D"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <circle cx="47.5" cy="67" r="3.6" fill="#30231D" />
              <circle cx="46.3" cy="65.7" r="1.2" fill="#FFFCF7" />
              <circle cx="72.5" cy="67" r="3.6" fill="#30231D" />
              <circle cx="71.3" cy="65.7" r="1.2" fill="#FFFCF7" />
            </>
          )}

          {/* Rosy Cheeks */}
          <ellipse cx="39" cy="73" rx="4.8" ry="2.8" fill="#FFB092" opacity="0.85" />
          <ellipse cx="81" cy="73" rx="4.8" ry="2.8" fill="#FFB092" opacity="0.85" />

          {/* Warm Smile */}
          <path
            d="M53 73.5C55.5 78.5 64.5 78.5 67 73.5"
            stroke="#30231D"
            strokeWidth="2.8"
            strokeLinecap="round"
          />

          <defs>
            <linearGradient
              id="potGradient"
              x1="60"
              y1="48"
              x2="60"
              y2="104"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#F47B43" />
              <stop offset="1" stopColor="#E65C1F" />
            </linearGradient>
          </defs>
        </svg>
      </motion.button>

      {activeMessage && (
        <AnimatePresence mode="wait">
          <motion.div
            key={activeMessage}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.22 }}
            className="relative max-w-xs rounded-2xl border border-[#F2D5C1] bg-[#FFFCF7] px-3.5 py-2.5 text-xs leading-relaxed font-medium text-[#30231D] shadow-[0_8px_24px_rgba(48,35,29,0.07)] sm:text-sm"
          >
            <span className="inline-flex items-center gap-1 font-bold text-[#F06424]">
              <Sparkles className="h-3 w-3" /> Chef Pip:
            </span>{" "}
            {activeMessage}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  );
}

/**
 * Subtle floating SVG food illustrations placed around the Hero showcase.
 * Respects prefers-reduced-motion automatically.
 */
export function FloatingIngredients() {
  const prefersReducedMotion = useReducedMotion();

  const items = [
    {
      id: "tomato",
      label: "Ripe Tomato",
      className: "-left-3 top-6 sm:-left-6 sm:top-8",
      delay: 0,
      duration: 4.4,
      svg: (
        <svg viewBox="0 0 48 48" className="h-10 w-10 sm:h-12 sm:w-12" aria-hidden="true">
          <circle cx="24" cy="26" r="15" fill="#F0543E" stroke="#30231D" strokeWidth="2.2" />
          <path d="M17 22C17 18 20 16 23 16" stroke="#FFC4B8" strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M24 11C21 8 17 9 18 12C21 13 23 12 24 14C25 12 27 13 30 12C31 9 27 8 24 11Z"
            fill="#5C9E68"
            stroke="#30231D"
            strokeWidth="1.8"
          />
        </svg>
      ),
    },
    {
      id: "carrot",
      label: "Fresh Carrot",
      className: "-right-2 top-10 sm:-right-5 sm:top-12",
      delay: 0.7,
      duration: 5.0,
      svg: (
        <svg viewBox="0 0 48 48" className="h-10 w-10 sm:h-12 sm:w-12" aria-hidden="true">
          <path
            d="M17 18C21 14 29 15 31 20C33 25 22 39 17 38C13 37 13 22 17 18Z"
            fill="#F47B43"
            stroke="#30231D"
            strokeWidth="2.2"
          />
          <path d="M26 15C28 10 33 9 34 12C31 15 29 16 26 15Z" fill="#6AA57A" stroke="#30231D" strokeWidth="1.8" />
          <path d="M23 14C23 9 26 7 28 10" stroke="#6AA57A" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="20" y1="23" x2="25" y2="25" stroke="#30231D" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="18" y1="29" x2="22" y2="30" stroke="#30231D" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: "leaf",
      label: "Basil Leaf",
      className: "left-4 -bottom-4 sm:left-8 sm:-bottom-5",
      delay: 1.1,
      duration: 4.8,
      svg: (
        <svg viewBox="0 0 48 48" className="h-9 w-9 sm:h-11 sm:w-11" aria-hidden="true">
          <path
            d="M12 34C12 20 22 12 36 12C36 26 28 36 12 34Z"
            fill="#78B584"
            stroke="#30231D"
            strokeWidth="2.2"
          />
          <path d="M13 33C20 27 27 21 34 14" stroke="#30231D" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: "avocado",
      label: "Ripe Avocado",
      className: "-right-2 bottom-8 sm:-right-5 sm:bottom-10",
      delay: 0.4,
      duration: 5.2,
      svg: (
        <svg viewBox="0 0 48 48" className="h-10 w-10 sm:h-12 sm:w-12" aria-hidden="true">
          <path
            d="M24 9C18 9 13 18 13 27C13 34.5 18 39 24 39C30 39 35 34.5 35 27C35 18 30 9 24 9Z"
            fill="#56885E"
            stroke="#30231D"
            strokeWidth="2.2"
          />
          <path
            d="M24 13C19.5 13 16.5 20 16.5 27C16.5 32.5 19.8 35.5 24 35.5C28.2 35.5 31.5 32.5 31.5 27C31.5 20 28.5 13 24 13Z"
            fill="#CFE6B8"
          />
          <circle cx="24" cy="27.5" r="5.2" fill="#9C5B34" stroke="#30231D" strokeWidth="1.8" />
        </svg>
      ),
    },
  ];

  return (
    <div className="pointer-events-none absolute inset-0 z-20" aria-hidden="true">
      {items.map((item) => (
        <motion.div
          key={item.id}
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  y: [0, -8, 0],
                  rotate: [-4, 4, -4],
                }
          }
          transition={{
            duration: item.duration,
            delay: item.delay,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className={cn(
            "absolute flex items-center justify-center rounded-2xl border border-[#F1E2D3] bg-[#FFFCF7]/95 p-1.5 shadow-[0_10px_25px_rgba(48,35,29,0.10)] backdrop-blur-sm",
            item.className,
          )}
        >
          {item.svg}
        </motion.div>
      ))}
    </div>
  );
}
