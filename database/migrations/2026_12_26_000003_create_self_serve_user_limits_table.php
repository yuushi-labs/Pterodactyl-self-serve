<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('self_serve_user_limits', function (Blueprint $table): void {
            $table->increments('id');
            $table->unsignedInteger('user_id')->unique();
            // NULL means "use the default limit" instead of an explicit value.
            $table->unsignedInteger('max_servers')->nullable();
            $table->unsignedInteger('max_memory')->nullable();
            $table->unsignedInteger('max_disk')->nullable();
            $table->unsignedInteger('max_cpu')->nullable();
            $table->timestamps();

            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('self_serve_user_limits');
    }
};
