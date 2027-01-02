import { MetadataRoute } from "next";
import { SEOContentData } from "@/lib/seo-content";
import { PLAYGROUND_CATEGORIES } from "@/lib/playground/categories";
import { getPublishedPosts } from "@/lib/blog/queries";
import { prisma } from "@/lib/prisma";

// Rebuilt hourly and whenever an article is published, so new posts (and new
// practice cases, within the hour) reach Google without a deploy.
export const revalidate = 3600;

const baseUrl = "https://prodsnap.in";

// Every entry used to carry `new Date()`, so a deploy that touched nothing
// still told Google the entire site had changed. That devalues the signal.
// Content-bearing routes now carry the date their content last actually moved
// — bump CONTENT_LAST_MODIFIED when the SEO content or page copy changes.
const CONTENT_LAST_MODIFIED = new Date("2026-09-23");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Routes whose content genuinely changes often.
  const frequentRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}`, changeFrequency: "daily" as const, priority: 1.0 },
    { url: `${baseUrl}/practice`, changeFrequency: "daily" as const, priority: 0.9 },
    { url: `${baseUrl}/mentors`, changeFrequency: "weekly" as const, priority: 0.7 },
  ].map((r) => ({ ...r, lastModified: new Date() }));

  // Stable marketing / conversion routes.
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/mentorship`, changeFrequency: "monthly" as const, priority: 0.9 },
    { url: `${baseUrl}/playground`, changeFrequency: "weekly" as const, priority: 0.8 },
    { url: `${baseUrl}/prodsense`, changeFrequency: "daily" as const, priority: 0.7 },
    ...PLAYGROUND_CATEGORIES.map((c) => ({ url: `${baseUrl}/playground/${c.slug}`, changeFrequency: "monthly" as const, priority: 0.6 })),
    { url: `${baseUrl}/how-it-works`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${baseUrl}/pricing`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${baseUrl}/about`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${baseUrl}/community`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${baseUrl}/exam`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${baseUrl}/contact`, changeFrequency: "yearly" as const, priority: 0.3 },
    { url: `${baseUrl}/terms`, changeFrequency: "yearly" as const, priority: 0.2 },
    { url: `${baseUrl}/privacy`, changeFrequency: "yearly" as const, priority: 0.2 },
  ].map((r) => ({ ...r, lastModified: CONTENT_LAST_MODIFIED }));

  // Category pillar pages.
  const pillarRoutes: MetadataRoute.Sitemap = [
    "/product-management",
    "/product-management-interview",
    "/frameworks",
    "/product-analytics",
    "/templates",
    "/glossary",
    "/ai-product-management",
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: CONTENT_LAST_MODIFIED,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  // Programmatic content pages, derived from the same source the routes render.
  const dynamicRoutes: MetadataRoute.Sitemap = [];
  Object.keys(SEOContentData).forEach((pillarId) => {
    Object.keys(SEOContentData[pillarId] || {}).forEach((slug) => {
      dynamicRoutes.push({
        url: `${baseUrl}/${pillarId}/${slug}`,
        lastModified: CONTENT_LAST_MODIFIED,
        changeFrequency: "monthly",
        priority: 0.7,
      });
    });
  });

  // Blog articles from the admin editor. A database hiccup must never take the
  // whole sitemap down, so a failure just omits them until the next rebuild.
  let blogRoutes: MetadataRoute.Sitemap = [];
  try {
    const posts = await getPublishedPosts(500);
    blogRoutes = [
      {
        url: `${baseUrl}/blog`,
        lastModified: posts[0]?.publishedAt ?? CONTENT_LAST_MODIFIED,
        changeFrequency: "weekly" as const,
        priority: 0.8,
      },
      ...posts.map((p) => ({
        url: `${baseUrl}/blog/${p.slug}`,
        lastModified: p.publishedAt ?? CONTENT_LAST_MODIFIED,
        changeFrequency: "monthly" as const,
        priority: 0.7,
      })),
    ];
  } catch (e) {
    console.error("[sitemap] blog posts unavailable", e);
  }

  // Every practice case. All cases are open to read, each with its own
  // canonical and description, so each is a landing page for the question a
  // candidate searches. Same failure rule as the blog: omit, never break.
  let caseRoutes: MetadataRoute.Sitemap = [];
  try {
    const cases = await prisma.practiceQuestion.findMany({
      select: { id: true, createdAt: true },
      orderBy: { createdAt: "asc" },
      take: 2000,
    });
    caseRoutes = cases.map((c) => ({
      url: `${baseUrl}/practice/${c.id}`,
      lastModified: c.createdAt,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    }));
  } catch (e) {
    console.error("[sitemap] practice cases unavailable", e);
  }

  return [...frequentRoutes, ...staticRoutes, ...pillarRoutes, ...dynamicRoutes, ...blogRoutes, ...caseRoutes];
}
