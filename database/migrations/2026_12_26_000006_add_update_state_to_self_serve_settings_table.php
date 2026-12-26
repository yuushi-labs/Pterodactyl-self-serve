<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('self_serve_settings', function (Blueprint $table): void {
            // Auto update is opt-in (OFF by default) so an administrator chooses it explicitly.
            $table->boolean('auto_update')->default(false);
            $table->timestamp('last_update_check_at')->nullable();
            $table->string('latest_known_version', 32)->nullable();
            $table->text('last_update_error')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('self_serve_settings', function (Blueprint $table): void {
            $table->dropColumn([
                'auto_update',
                'last_update_check_at',
                'latest_known_version',
                'last_update_error',
            ]);
        });
    }
};
