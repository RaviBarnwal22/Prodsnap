// Shown the moment /admin is opened, while the dashboard's queries run.
export default function AdminLoading() {
    return (
        <div className="min-h-screen bg-gray-900">
            <div className="bg-gray-950 border-b border-gray-800 h-16" />
            <main className="container mx-auto px-4 py-8 animate-pulse" aria-busy="true" aria-label="Loading the admin dashboard">
                <div className="h-10 w-72 bg-gray-800 rounded-xl mb-3" />
                <div className="h-4 w-96 max-w-full bg-gray-800 rounded mb-12" />
                <div className="h-32 md:w-1/2 bg-gray-800 rounded-3xl mb-8" />
                <div className="flex gap-3 mb-6">
                    {[0, 1, 2, 3].map(i => <div key={i} className="h-10 w-28 bg-gray-800 rounded-xl" />)}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-36 bg-gray-800 rounded-2xl" />)}
                </div>
            </main>
        </div>
    )
}
